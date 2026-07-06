import { Volume2, Square } from "lucide-react";
import type { TtsProvider } from "@/lib/tts/types";

export function AudioPlayerButton({
  text,
  tts,
  onPlayed,
}: {
  text: string;
  tts: TtsProvider;
  onPlayed?: () => void;
}) {
  const active = tts.status === "preparing" || tts.status === "playing";
  const isCurrentText = tts.preparedText === text.trim();
  const label =
    tts.status === "preparing" && isCurrentText
      ? "正在准备声音"
      : tts.status === "ready" && isCurrentText
        ? "可以播放"
        : tts.status === "playing" && isCurrentText
          ? "正在播放"
          : "播放回答";

  return (
    <div>
      <button
        type="button"
        disabled={!text}
        onClick={async () => {
          const didPlay = await tts.play(text);
          if (didPlay) onPlayed?.();
        }}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-stone-950 px-5 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {active ? <Square size={17} /> : <Volume2 size={18} />}
        {label}
      </button>
      {tts.error ? <p className="mt-2 text-[13px] leading-5 text-red-700">{tts.error}</p> : null}
    </div>
  );
}
