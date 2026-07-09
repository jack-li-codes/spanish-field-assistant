import type { LanguageCode, SpeechStatus } from "@/lib/types/conversation";

export type SpeechInputSnapshot = {
  partialText: string;
  finalText: string;
  status: SpeechStatus;
  error: string | null;
};

export type SpeechDebugSnapshot = {
  listenSessionId: number;
  recognitionInstanceId: number | null;
  lastStartAttemptAt: number | null;
  lastStartResult: "none" | "called" | "started" | "failed" | "timeout";
  lastErrorName: string | null;
  lastErrorMessage: string | null;
  lastOnStartAt: number | null;
  lastOnResultAt: number | null;
  lastOnEndAt: number | null;
  lastTranscript: string;
  permissionState: "granted" | "prompt" | "denied" | "unknown";
  recognitionActive: boolean;
  lastCallbackIgnoredAsStale: boolean;
};

export type SpeechInputProvider = SpeechInputSnapshot & {
  language: LanguageCode;
  start: () => void;
  stop: () => void;
  cancel: () => void;
  reset: () => void;
  consumeFinalText: () => string;
  clearFinalText: () => void;
  isSupported: boolean;
  debug: SpeechDebugSnapshot;
};
