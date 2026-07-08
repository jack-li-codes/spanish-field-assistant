export type TtsStatus = "idle" | "preparing" | "ready" | "playing" | "error";

export type TtsPlaybackResult =
  | { status: "ended"; started: true }
  | { status: "failed"; started: boolean; error: string }
  | { status: "canceled"; started: boolean };

export type TtsProvider = {
  status: TtsStatus;
  error: string | null;
  preparedText: string | null;
  prepare: (text: string) => Promise<void>;
  play: (text: string) => Promise<TtsPlaybackResult>;
  stop: () => void;
  clear: () => void;
};
