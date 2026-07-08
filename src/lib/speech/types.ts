import type { LanguageCode, SpeechStatus } from "@/lib/types/conversation";

export type SpeechInputSnapshot = {
  partialText: string;
  finalText: string;
  status: SpeechStatus;
  error: string | null;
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
};
