import { Volume2, Square } from "lucide-react";
import type { TtsProvider } from "@/lib/tts/types";
import { isPlaybackActiveForText } from "@/lib/tts/playbackLifecycle";

export function AudioPlayerButton({
  text,
  tts,
  label,
  variant = "primary",
  onPlaybackEnd,
}: {
  text: string;
  tts: TtsProvider;
  label: string;
  variant?: "primary" | "secondary";
  onPlaybackEnd?: () => void;
}) {
  const isCurrentText = tts.preparedText === text.trim();
  const active = isPlaybackActiveForText(tts.status, tts.preparedText, text);
  const buttonLabel =
    tts.status === "preparing" && isCurrentText
      ? "正在准备声音"
      : tts.status === "playing" && isCurrentText
          ? "正在播放"
          : tts.status === "error" && isCurrentText
            ? "播放失败，请重试"
            : label;

  return (
    <div>
      <button
        type="button"
        disabled={!text || active}
        onClick={async () => {
          const result = await tts.play(text);
          if (result.status === "ended" && result.started) onPlaybackEnd?.();
        }}
        className={
          variant === "primary"
            ? "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-stone-950 px-5 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            : "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-5 text-[15px] font-semibold text-stone-900 disabled:cursor-not-allowed disabled:opacity-40"
        }
      >
        {active ? <Square size={17} /> : <Volume2 size={18} />}
        {buttonLabel}
      </button>
      {tts.error && isCurrentText ? <p className="mt-2 text-[13px] leading-5 text-red-700">{tts.error}</p> : null}
    </div>
  );
}
