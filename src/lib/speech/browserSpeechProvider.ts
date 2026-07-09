"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LanguageCode, SpeechStatus } from "@/lib/types/conversation";
import type { SpeechInputProvider } from "@/lib/speech/types";
import {
  appendFinalTextBuffer,
  collectSpeechResultText,
  consumeFinalTextBuffer,
  getDisposedRecognitionSessionId,
  getSpeechStartFailureState,
  isFatalSpeechError,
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

export function useBrowserSpeechProvider(language: LanguageCode): SpeechInputProvider {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeSessionIdRef = useRef(0);
  const shouldRestartRef = useRef(false);
  const userStoppedRef = useRef(false);
  const userCanceledRef = useRef(false);
  const fatalErrorRef = useRef(false);
  const statusRef = useRef<SpeechStatus>("idle");
  const finalTextRef = useRef("");
  const restartTimerRef = useRef<number | null>(null);
  const restartWindowStartRef = useRef(0);
  const restartCountRef = useRef(0);
  const firstInterimAtRef = useRef<number | null>(null);
  const firstFinalAtRef = useRef<number | null>(null);
  const createRecognitionRef = useRef<(reason: "user-start" | "auto-restart") => void>(() => {});

  const [partialText, setPartialText] = useState("");
  const [finalText, setFinalText] = useState("");
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const isSupported =
    typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const setSpeechStatus = useCallback((next: SpeechStatus | ((current: SpeechStatus) => SpeechStatus)) => {
    const resolved = typeof next === "function" ? next(statusRef.current) : next;
    statusRef.current = resolved;
    setStatus(resolved);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (!restartTimerRef.current) return;
    window.clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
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
    return shouldAcceptRecognitionCallback({
      activeSessionId: activeSessionIdRef.current,
      eventSessionId: sessionId,
      recognitionMatches: recognitionRef.current === recognition,
    });
  }, []);

  const disposeRecognition = useCallback(
    (options: { advanceSession?: boolean } = {}) => {
      clearRestartTimer();
      if (options.advanceSession) {
        activeSessionIdRef.current = getDisposedRecognitionSessionId(activeSessionIdRef.current);
      }

      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (!recognition) return;

      detachRecognitionHandlers(recognition);
      try {
        recognition.abort();
      } catch {}
    },
    [clearRestartTimer]
  );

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
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognitionRef.current = recognition;
      firstInterimAtRef.current = null;
      firstFinalAtRef.current = null;

      recognition.onstart = () => {
        if (!isCurrentSession(sessionId, recognition)) return;
        debugSpeech("recognition onstart", { sessionId, reason });
        setError(null);
        setPartialText("");
        setSpeechStatus("listening");
      };

      recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
        if (!isCurrentSession(sessionId, recognition)) return;

        const { interim, committed } = collectSpeechResultText(event);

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

        if (isFatalSpeechError(code)) {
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

        recognitionRef.current = null;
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
      } catch (startError) {
        if (!isCurrentSession(sessionId, recognition)) return;
        shouldRestartRef.current = false;
        recognitionRef.current = null;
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
        debugSpeech("recognition start failed", {
          sessionId,
          errorName,
        });
      }
    },
    [appendFinalText, clearRestartTimer, disposeRecognition, isCurrentSession, isSupported, language, setSpeechStatus]
  );

  useEffect(() => {
    createRecognitionRef.current = createRecognition;
  }, [createRecognition]);

  const reset = useCallback(() => {
    shouldRestartRef.current = false;
    userStoppedRef.current = false;
    userCanceledRef.current = true;
    disposeRecognition({ advanceSession: true });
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
    disposeRecognition({ advanceSession: true });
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
  };
}
