import { Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";

export function RecordButton(props: {
  isListening: boolean;
  onStart: () => void;
  onStop: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.isListening ? props.onStop : props.onStart}
      className={cn(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition",
        props.isListening
          ? "bg-red-700 text-white shadow-[0_12px_28px_rgba(185,28,28,0.22)]"
          : "bg-stone-950 text-white shadow-[0_12px_28px_rgba(28,25,23,0.18)]",
        props.disabled && "cursor-not-allowed opacity-50"
      )}
    >
      {props.isListening ? <Square size={17} /> : <Mic size={18} />}
      {props.isListening ? "停止" : "开始说话"}
    </button>
  );
}
