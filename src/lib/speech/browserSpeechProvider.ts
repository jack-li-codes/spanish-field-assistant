"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LanguageCode, SpeechStatus } from "@/lib/types/conversation";
import type { SpeechDebugSnapshot, SpeechInputProvider } from "@/lib/speech/types";
import {
  appendFinalTextBuffer,
  collectSpeechResultText,
  consumeFinalTextBuffer,
  getDisposedRecognitionSessionId,
  getSpeechNoResultRetryState,
  getSpeechStartTimeoutState,
  getSpeechStartFailureState,
  isFatalSpeechErrorForSession,
  isRetryableStartedWithoutResultError,
  isSpeechStartBusy,
  shouldAcceptRecognitionCallback,
  shouldAutoRestartRecognition,
} from "@/lib/speech/browserSpeechLifecycle";

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type BrowserSpeechRecognitionEvent = Event & {
  resultIndex: number;
  results: SpeechRecognitionResultList;
};

declare global {
  interface Window {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  }
}

const AUTO_RESTART_DELAY_MS = 300;
const RESTART_WINDOW_MS = 10_000;
const MAX_RESTARTS_IN_WINDOW = 5;
let nextRecognitionInstanceId = 1;

type BrowserSpeechProviderOptions = {
  startTimeoutMs?: number;
};

function debugSpeech(event: string, details: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV !== "development") return;
  console.debug("[speech]", event, { at: Date.now(), ...details });
}

function getSpeechErrorMessage(code: string) {
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "请允许麦克风权限后重试。你仍然可以打字输入。";
  }
  if (code === "audio-capture") {
    return "没有找到可用麦克风，请检查设备后重试。";
  }
  if (code === "no-speech") {
    return "暂时没有听到清晰语音，正在继续监听。";
  }
  if (code === "network") {
    return "语音识别暂时中断，正在恢复。";
  }
  return `语音识别失败：${code}`;
}

function detachRecognitionHandlers(recognition: BrowserSpeechRecognition) {
  recognition.onstart = null;
  recognition.onresult = null;
  recognition.onerror = null;
  recognition.onend = null;
}

function createInitialDebugSnapshot(): SpeechDebugSnapshot {
  return {
    listenSessionId: 0,
    recognitionInstanceId: null,
    lastStartAttemptAt: null,
    lastStartResult: "none",
    lastErrorName: null,
    lastErrorMessage: null,
    lastOnStartAt: null,
    lastOnResultAt: null,
    lastOnEndAt: null,
    lastTranscript: "",
    permissionState: "unknown",
    recognitionActive: false,
    lastCallbackIgnoredAsStale: false,
  };
}

export function useBrowserSpeechProvider(
  language: LanguageCode,
  options: BrowserSpeechProviderOptions = {}
): SpeechInputProvider {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeSessionIdRef = useRef(0);
  const activeRecognitionInstanceIdRef = useRef<number | null>(null);
  const shouldRestartRef = useRef(false);
  const userStoppedRef = useRef(false);
  const userCanceledRef = useRef(false);
  const fatalErrorRef = useRef(false);
  const statusRef = useRef<SpeechStatus>("idle");
  const finalTextRef = useRef("");
  const restartTimerRef = useRef<number | null>(null);
  const startTimeoutRef = useRef<number | null>(null);
  const restartWindowStartRef = useRef(0);
  const restartCountRef = useRef(0);
  const firstInterimAtRef = useRef<number | null>(null);
  const firstFinalAtRef = useRef<number | null>(null);
  const createRecognitionRef = useRef<(reason: "user-start" | "auto-restart") => void>(() => {});
  const isMountedRef = useRef(false);

  const [partialText, setPartialText] = useState("");
  const [finalText, setFinalText] = useState("");
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [debug, setDebug] = useState<SpeechDebugSnapshot>(() => createInitialDebugSnapshot());

  const isSupported =
    typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const setSpeechStatus = useCallback((next: SpeechStatus | ((current: SpeechStatus) => SpeechStatus)) => {
    const resolved = typeof next === "function" ? next(statusRef.current) : next;
    statusRef.current = resolved;
    setStatus(resolved);
  }, []);

  const updateDebug = useCallback((next: Partial<SpeechDebugSnapshot>) => {
    if (!isMountedRef.current) return;
    setDebug((current) => ({ ...current, ...next }));
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (!restartTimerRef.current) return;
    window.clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
  }, []);

  const clearStartTimeout = useCallback(() => {
    if (!startTimeoutRef.current) return;
    window.clearTimeout(startTimeoutRef.current);
    startTimeoutRef.current = null;
  }, []);

  const clearFinalText = useCallback(() => {
    finalTextRef.current = "";
    setFinalText("");
  }, []);

  const consumeFinalText = useCallback(() => {
    const { committed, remaining } = consumeFinalTextBuffer(finalTextRef.current);
    if (!committed) return "";
    finalTextRef.current = remaining;
    setFinalText(remaining);
    return committed;
  }, []);

  const appendFinalText = useCallback((committed: string) => {
    finalTextRef.current = appendFinalTextBuffer(finalTextRef.current, committed);
    setFinalText(finalTextRef.current);
  }, []);

  const isCurrentSession = useCallback((sessionId: number, recognition: BrowserSpeechRecognition) => {
    const isCurrent = shouldAcceptRecognitionCallback({
      activeSessionId: activeSessionIdRef.current,
      eventSessionId: sessionId,
      recognitionMatches: recognitionRef.current === recognition,
    });
    if (!isCurrent) updateDebug({ lastCallbackIgnoredAsStale: true });
    return isCurrent;
  }, [updateDebug]);

  const disposeRecognition = useCallback(
    (options: { advanceSession?: boolean; clearDebugError?: boolean } = {}) => {
      clearRestartTimer();
      clearStartTimeout();
      if (options.advanceSession) {
        activeSessionIdRef.current = getDisposedRecognitionSessionId(activeSessionIdRef.current);
      }

      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      activeRecognitionInstanceIdRef.current = null;
      updateDebug({
        listenSessionId: activeSessionIdRef.current,
        recognitionInstanceId: null,
        recognitionActive: false,
        lastCallbackIgnoredAsStale: false,
        ...(options.clearDebugError ? { lastErrorName: null, lastErrorMessage: null } : {}),
      });
      if (!recognition) return;

      detachRecognitionHandlers(recognition);
      try {
        recognition.abort();
      } catch {}
    },
    [clearRestartTimer, clearStartTimeout, updateDebug]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return;

    let permissionStatus: PermissionStatus | null = null;
    let disposed = false;

    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((statusResult) => {
        if (disposed) return;
        permissionStatus = statusResult;
        updateDebug({ permissionState: statusResult.state });
        statusResult.onchange = () => {
          updateDebug({ permissionState: statusResult.state });
        };
      })
      .catch(() => {
        updateDebug({ permissionState: "unknown" });
      });

    return () => {
      disposed = true;
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, [updateDebug]);

  const createRecognition = useCallback(
    (reason: "user-start" | "auto-restart") => {
      clearRestartTimer();

      if (!isSupported) {
        setError("这个浏览器不支持语音识别，请改用文字输入。");
        setSpeechStatus("error");
        return;
      }

      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition) return;

      disposeRecognition();

      const sessionId = getDisposedRecognitionSessionId(activeSessionIdRef.current);
      activeSessionIdRef.current = sessionId;

      const recognition = new Recognition();
      const recognitionInstanceId = nextRecognitionInstanceId;
      nextRecognitionInstanceId += 1;
      let sessionHasStarted = false;
      let sessionHasResult = false;
      let sessionBestInterim = "";
      let sessionHandledNoResult = false;
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognitionRef.current = recognition;
      activeRecognitionInstanceIdRef.current = recognitionInstanceId;
      firstInterimAtRef.current = null;
      firstFinalAtRef.current = null;
      updateDebug({
        listenSessionId: sessionId,
        recognitionInstanceId,
        lastStartAttemptAt: Date.now(),
        lastStartResult: "called",
        lastErrorName: null,
        lastErrorMessage: null,
        lastOnStartAt: null,
        lastOnResultAt: null,
        lastOnEndAt: null,
        lastTranscript: "",
        recognitionActive: true,
        lastCallbackIgnoredAsStale: false,
      });

      recognition.onstart = () => {
        if (!isCurrentSession(sessionId, recognition)) return;
        sessionHasStarted = true;
        clearStartTimeout();
        debugSpeech("recognition onstart", { sessionId, reason });
        setError(null);
        setPartialText("");
        setSpeechStatus("listening");
        updateDebug({
          lastStartResult: "started",
          lastOnStartAt: Date.now(),
          recognitionActive: true,
          lastCallbackIgnoredAsStale: false,
        });
      };

      recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
        if (!isCurrentSession(sessionId, recognition)) return;
        clearStartTimeout();

        const { interim, committed } = collectSpeechResultText(event);
        const transcript = committed || interim;
        if (transcript) {
          sessionHasResult = true;
          if (interim) sessionBestInterim = interim;
          if (committed) sessionBestInterim = "";
        }
        updateDebug({
          lastOnResultAt: Date.now(),
          lastTranscript: transcript,
          recognitionActive: true,
          lastCallbackIgnoredAsStale: false,
        });

        if (interim) {
          if (!firstInterimAtRef.current) {
            firstInterimAtRef.current = Date.now();
            debugSpeech("first interim result", { sessionId });
          }
          setPartialText(interim);
        }

        if (committed) {
          if (!firstFinalAtRef.current) {
            firstFinalAtRef.current = Date.now();
            debugSpeech("first final result", { sessionId });
          }
          appendFinalText(committed);
          setPartialText("");
        }
      };

      recognition.onerror = (event) => {
        if (!isCurrentSession(sessionId, recognition)) return;

        const code = event.error || "unknown";
        debugSpeech("recognition onerror", { sessionId, code });
        clearStartTimeout();
        const retryableNoResult = isRetryableStartedWithoutResultError(code, sessionHasStarted, sessionHasResult);
        const errorMessage = retryableNoResult ? getSpeechNoResultRetryState().error : getSpeechErrorMessage(code);
        updateDebug({
          lastErrorName: code,
          lastErrorMessage: errorMessage,
          recognitionActive: recognitionRef.current === recognition,
          lastCallbackIgnoredAsStale: false,
        });

        if (retryableNoResult) {
          sessionHandledNoResult = true;
          shouldRestartRef.current = false;
          userStoppedRef.current = false;
          userCanceledRef.current = true;
          recognitionRef.current = null;
          activeRecognitionInstanceIdRef.current = null;
          activeSessionIdRef.current = getDisposedRecognitionSessionId(activeSessionIdRef.current);
          detachRecognitionHandlers(recognition);
          try {
            recognition.abort();
          } catch {}
          setPartialText("");
          setError(errorMessage);
          setSpeechStatus("idle");
          updateDebug({
            listenSessionId: activeSessionIdRef.current,
            recognitionInstanceId: null,
            recognitionActive: false,
            lastStartResult: "failed",
          });
          return;
        }

        if (code === "aborted") {
          if (userCanceledRef.current) {
            setError(null);
            setSpeechStatus("idle");
          } else if (userStoppedRef.current) {
            setError(null);
            setSpeechStatus("ready");
          }
          return;
        }

        if (isFatalSpeechErrorForSession(code, sessionHasStarted, sessionHasResult)) {
          fatalErrorRef.current = true;
          shouldRestartRef.current = false;
          setError(getSpeechErrorMessage(code));
          setSpeechStatus("error");
          return;
        }

        setError(code === "no-speech" ? null : getSpeechErrorMessage(code));
        if (shouldRestartRef.current && !userStoppedRef.current && !userCanceledRef.current) {
          setSpeechStatus("recovering");
        }
      };

      recognition.onend = () => {
        if (!isCurrentSession(sessionId, recognition)) {
          debugSpeech("recognition onend ignored", { sessionId, reason: "old-session" });
          return;
        }

        clearStartTimeout();

        if (sessionBestInterim && !finalTextRef.current) {
          appendFinalText(sessionBestInterim);
          setPartialText("");
        }

        if (sessionHasStarted && !sessionHasResult && !sessionHandledNoResult) {
          const retryState = getSpeechNoResultRetryState();
          shouldRestartRef.current = false;
          userStoppedRef.current = false;
          userCanceledRef.current = true;
          recognitionRef.current = null;
          activeRecognitionInstanceIdRef.current = null;
          activeSessionIdRef.current = getDisposedRecognitionSessionId(activeSessionIdRef.current);
          detachRecognitionHandlers(recognition);
          setPartialText("");
          setError(retryState.error);
          setSpeechStatus(retryState.status);
          updateDebug({
            listenSessionId: activeSessionIdRef.current,
            lastOnEndAt: Date.now(),
            recognitionInstanceId: null,
            lastErrorName: "no-result",
            lastErrorMessage: retryState.error,
            recognitionActive: false,
            lastCallbackIgnoredAsStale: false,
          });
          return;
        }

        recognitionRef.current = null;
        activeRecognitionInstanceIdRef.current = null;
        updateDebug({
          lastOnEndAt: Date.now(),
          recognitionInstanceId: null,
          recognitionActive: false,
          lastCallbackIgnoredAsStale: false,
        });
        const now = Date.now();
        if (!restartWindowStartRef.current || now - restartWindowStartRef.current > RESTART_WINDOW_MS) {
          restartWindowStartRef.current = now;
          restartCountRef.current = 0;
        }

        const decision = shouldAutoRestartRecognition({
          isCurrentSession: true,
          shouldRestart: shouldRestartRef.current,
          userStopped: userStoppedRef.current,
          userCanceled: userCanceledRef.current,
          hasFatalError: fatalErrorRef.current,
          restartCount: restartCountRef.current,
          maxRestarts: MAX_RESTARTS_IN_WINDOW,
        });

        debugSpeech("recognition onend", {
          sessionId,
          reason: decision.reason,
          status: statusRef.current,
          restartCount: restartCountRef.current,
          willRestart: decision.shouldRestart,
        });

        if (decision.shouldRestart) {
          restartCountRef.current += 1;
          setError(null);
          setSpeechStatus("recovering");
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            if (!shouldRestartRef.current || userStoppedRef.current || userCanceledRef.current || fatalErrorRef.current) return;
            debugSpeech("auto restart", { previousSessionId: sessionId, restartCount: restartCountRef.current });
            createRecognitionRef.current("auto-restart");
          }, AUTO_RESTART_DELAY_MS);
          return;
        }

        if (decision.reason === "restart-limit") {
          shouldRestartRef.current = false;
          setError("语音识别连续中断，请稍后再点开始说话。");
          setSpeechStatus("error");
        } else if (decision.reason === "user-canceled") {
          setPartialText("");
          setError(null);
          setSpeechStatus("idle");
        } else if (decision.reason === "fatal-error") {
          setSpeechStatus("error");
        } else {
          setError(null);
          setSpeechStatus("ready");
        }

        userStoppedRef.current = false;
        userCanceledRef.current = false;
      };

      setSpeechStatus(reason === "auto-restart" ? "recovering" : "requesting-permission");
      debugSpeech("recognition start", { sessionId, reason, language });

      try {
        recognition.start();
        if (options.startTimeoutMs && reason === "user-start") {
          startTimeoutRef.current = window.setTimeout(() => {
            startTimeoutRef.current = null;
            if (!isCurrentSession(sessionId, recognition)) return;

            const timeoutState = getSpeechStartTimeoutState();
            shouldRestartRef.current = false;
            userStoppedRef.current = false;
            userCanceledRef.current = true;
            recognitionRef.current = null;
            activeRecognitionInstanceIdRef.current = null;
            activeSessionIdRef.current = getDisposedRecognitionSessionId(activeSessionIdRef.current);
            detachRecognitionHandlers(recognition);
            try {
              recognition.abort();
            } catch {}
            setPartialText("");
            setError(timeoutState.error);
            setSpeechStatus(timeoutState.status);
            updateDebug({
              listenSessionId: activeSessionIdRef.current,
              recognitionInstanceId: null,
              lastStartResult: "timeout",
              lastErrorName: "start-timeout",
              lastErrorMessage: timeoutState.error,
              recognitionActive: false,
              lastCallbackIgnoredAsStale: false,
            });
          }, options.startTimeoutMs);
        }
      } catch (startError) {
        if (!isCurrentSession(sessionId, recognition)) return;
        shouldRestartRef.current = false;
        recognitionRef.current = null;
        activeRecognitionInstanceIdRef.current = null;
        activeSessionIdRef.current = getDisposedRecognitionSessionId(activeSessionIdRef.current);
        detachRecognitionHandlers(recognition);
        try {
          recognition.abort();
        } catch {}
        const errorName = startError instanceof Error ? startError.name : "unknown";
        const failureState = getSpeechStartFailureState(errorName);
        fatalErrorRef.current = failureState.fatal;
        setError(failureState.error);
        setSpeechStatus(failureState.status);
        updateDebug({
          listenSessionId: activeSessionIdRef.current,
          recognitionInstanceId: null,
          lastStartResult: "failed",
          lastErrorName: errorName,
          lastErrorMessage: failureState.error,
          recognitionActive: false,
          lastCallbackIgnoredAsStale: false,
        });
        debugSpeech("recognition start failed", {
          sessionId,
          errorName,
        });
      }
    },
    [
      appendFinalText,
      clearRestartTimer,
      clearStartTimeout,
      disposeRecognition,
      isCurrentSession,
      isSupported,
      language,
      options.startTimeoutMs,
      setSpeechStatus,
      updateDebug,
    ]
  );

  useEffect(() => {
    createRecognitionRef.current = createRecognition;
  }, [createRecognition]);

  const reset = useCallback(() => {
    shouldRestartRef.current = false;
    userStoppedRef.current = false;
    userCanceledRef.current = true;
    disposeRecognition({ advanceSession: true, clearDebugError: true });
    setPartialText("");
    clearFinalText();
    setError(null);
    setSpeechStatus("idle");
  }, [clearFinalText, disposeRecognition, setSpeechStatus]);

  const stop = useCallback(() => {
    clearRestartTimer();
    shouldRestartRef.current = false;
    userStoppedRef.current = true;
    userCanceledRef.current = false;
    const recognition = recognitionRef.current;
    if (!recognition) {
      setSpeechStatus("ready");
      return;
    }

    setSpeechStatus((current) =>
      current === "listening" || current === "requesting-permission" || current === "recovering" ? "processing" : current
    );
    try {
      recognition.stop();
    } catch {
      setSpeechStatus("ready");
    }
  }, [clearRestartTimer, setSpeechStatus]);

  const cancel = useCallback(() => {
    shouldRestartRef.current = false;
    userStoppedRef.current = false;
    userCanceledRef.current = true;
    disposeRecognition({ advanceSession: true, clearDebugError: true });
    setPartialText("");
    clearFinalText();
    setError(null);
    setSpeechStatus("idle");
  }, [clearFinalText, disposeRecognition, setSpeechStatus]);

  const start = useCallback(() => {
    if (isSpeechStartBusy(statusRef.current)) {
      debugSpeech("start ignored", { status: statusRef.current });
      return;
    }

    setError(null);
    shouldRestartRef.current = true;
    userStoppedRef.current = false;
    userCanceledRef.current = false;
    fatalErrorRef.current = false;
    restartWindowStartRef.current = 0;
    restartCountRef.current = 0;
    createRecognition("user-start");
  }, [createRecognition]);

  useEffect(() => {
    return () => {
      shouldRestartRef.current = false;
      userStoppedRef.current = false;
      userCanceledRef.current = true;
      disposeRecognition({ advanceSession: true });
    };
  }, [disposeRecognition]);

  return {
    language,
    partialText,
    finalText,
    status,
    error,
    start,
    stop,
    cancel,
    reset,
    consumeFinalText,
    clearFinalText,
    isSupported,
    debug,
  };
}
