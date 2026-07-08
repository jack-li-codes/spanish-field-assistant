import { X } from "lucide-react";
import type { TtsProvider } from "@/lib/tts/types";
import { AudioPlayerButton } from "@/components/audio/AudioPlayerButton";

export function ShowToOtherModal(props: {
  text: string | null;
  onClose: () => void;
  tts: TtsProvider;
}) {
  if (!props.text) return null;

  return (
    <div className="fixed inset-0 z-50 flex min-h-dvh flex-col bg-[#fbfaf7] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={props.onClose}
          className="flex size-11 items-center justify-center rounded-full bg-stone-100 text-stone-800"
          aria-label="返回"
        >
          <X size={22} />
        </button>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <p className="w-full text-balance text-center text-[clamp(34px,9vw,76px)] font-semibold leading-tight text-stone-950">
          {props.text}
        </p>
      </div>
      <div className="mx-auto flex w-full max-w-sm items-center justify-center gap-3">
        <AudioPlayerButton text={props.text} tts={props.tts} label="可以播放" />
        <button
          type="button"
          onClick={props.onClose}
          className="min-h-12 rounded-full border border-stone-300 px-5 text-[15px] font-semibold text-stone-900"
        >
          返回
        </button>
      </div>
    </div>
  );
}
