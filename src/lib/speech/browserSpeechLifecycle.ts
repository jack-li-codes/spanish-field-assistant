import type { SpeechStatus } from "@/lib/types/conversation";

export const RECOVERABLE_SPEECH_ERRORS = new Set(["no-speech", "network", "unknown"]);
export const FATAL_SPEECH_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture"]);

export type SpeechEndReason =
  | "old-session"
  | "user-stopped"
  | "user-canceled"
  | "fatal-error"
  | "restart"
  | "restart-limit"
  | "inactive";

export type RestartDecision = {
  shouldRestart: boolean;
  reason: SpeechEndReason;
};

export type RestartDecisionInput = {
  isCurrentSession: boolean;
  shouldRestart: boolean;
  userStopped: boolean;
  userCanceled: boolean;
  hasFatalError: boolean;
  restartCount: number;
  maxRestarts: number;
};

export type SpeechResultLike = {
  isFinal: boolean;
  0?: {
    transcript?: string;
  };
};

export type SpeechResultEventLike = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechResultLike;
  };
};

export function isSpeechStartBusy(status: SpeechStatus) {
  return status === "requesting-permission" || status === "listening" || status === "processing" || status === "recovering";
}

export function isFatalSpeechError(code: string) {
  return FATAL_SPEECH_ERRORS.has(code);
}

export function getSpeechStartFailureState(errorName: string) {
  return {
    fatal: errorName !== "InvalidStateError",
    status: (errorName === "InvalidStateError" ? "idle" : "error") as SpeechStatus,
    error:
      errorName === "InvalidStateError"
        ? "语音识别没有启动，请再点一次开始说话。"
        : "语音识别启动失败，请重试或改用文字输入。",
  };
}

export function getSpeechStartTimeoutState() {
  return {
    status: "idle" as SpeechStatus,
    error: "没有开始录音，请再点一次开始说话",
  };
}

export function getSpeechNoResultRetryState() {
  return {
    status: "idle" as SpeechStatus,
    error: "这次没有识别到声音，请再点一次开始说话",
  };
}

export function isRetryableStartedWithoutResultError(code: string, hasStarted: boolean, hasResult: boolean) {
  if (!hasStarted || hasResult) return false;
  return code === "aborted" || code === "no-speech" || code === "audio-capture" || code === "network" || code === "unknown";
}

export function isFatalSpeechErrorForSession(code: string, hasStarted: boolean, hasResult: boolean) {
  if (isRetryableStartedWithoutResultError(code, hasStarted, hasResult)) return false;
  return isFatalSpeechError(code);
}

export function shouldAcceptRecognitionEvent(activeSessionId: number, eventSessionId: number) {
  return activeSessionId === eventSessionId;
}

export function shouldAcceptRecognitionCallback(input: {
  activeSessionId: number;
  eventSessionId: number;
  recognitionMatches: boolean;
}) {
  return shouldAcceptRecognitionEvent(input.activeSessionId, input.eventSessionId) && input.recognitionMatches;
}

export function getDisposedRecognitionSessionId(currentSessionId: number) {
  return currentSessionId + 1;
}

export function getNextListenSessionKey(currentSessionKey: number) {
  return currentSessionKey + 1;
}

export function shouldShowSpeechDebugPanel(search: string | URLSearchParams) {
  const params = typeof search === "string" ? new URLSearchParams(search.startsWith("?") ? search.slice(1) : search) : search;
  return params.get("debugSpeech") === "1";
}

export function shouldAutoRestartRecognition(input: RestartDecisionInput): RestartDecision {
  if (!input.isCurrentSession) return { shouldRestart: false, reason: "old-session" };
  if (input.userCanceled) return { shouldRestart: false, reason: "user-canceled" };
  if (input.userStopped) return { shouldRestart: false, reason: "user-stopped" };
  if (input.hasFatalError) return { shouldRestart: false, reason: "fatal-error" };
  if (!input.shouldRestart) return { shouldRestart: false, reason: "inactive" };
  if (input.restartCount >= input.maxRestarts) return { shouldRestart: false, reason: "restart-limit" };
  return { shouldRestart: true, reason: "restart" };
}

export function appendCommittedTranscript(draft: string, committedText: string) {
  return `${draft.trim()} ${committedText.trim()}`.trim();
}

export function collectSpeechResultText(event: SpeechResultEventLike) {
  let interim = "";
  let committed = "";

  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const result = event.results[index];
    const transcript = result[0]?.transcript?.trim() || "";
    if (!transcript) continue;
    if (result.isFinal) committed = `${committed} ${transcript}`.trim();
    else interim = `${interim} ${transcript}`.trim();
  }

  return { interim, committed };
}

export function appendFinalTextBuffer(currentFinalText: string, committedText: string) {
  return `${currentFinalText} ${committedText}`.trim();
}

export function consumeFinalTextBuffer(currentFinalText: string) {
  return {
    committed: currentFinalText.trim(),
    remaining: "",
  };
}
