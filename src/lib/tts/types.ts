export type TtsStatus = "idle" | "preparing" | "ready" | "playing" | "error";

export type TtsProvider = {
  status: TtsStatus;
  error: string | null;
  preparedText: string | null;
  prepare: (text: string) => Promise<void>;
  play: (text: string) => Promise<boolean>;
  stop: () => void;
  clear: () => void;
};
