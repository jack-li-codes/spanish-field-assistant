import { Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";

type RecordButtonState = "idle" | "starting" | "recording" | "transcribing";

export function RecordButton(props: {
  isListening: boolean;
  onStart: () => void;
  onStop: () => void;
  disabled?: boolean;
  state?: RecordButtonState;
}) {
  const state: RecordButtonState = props.state || (props.isListening ? "recording" : "idle");
  const isRecording = state === "recording";
  const isBusy = state === "starting" || state === "transcribing";
  const label =
    state === "starting" ? "正在打开麦克风…" : state === "transcribing" ? "正在转写…" : isRecording ? "停止" : "开始说话";

  return (
    <button
      type="button"
      disabled={props.disabled || isBusy}
      onClick={isRecording ? props.onStop : props.onStart}
      className={cn(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition",
        isRecording
          ? "bg-red-700 text-white shadow-[0_12px_28px_rgba(185,28,28,0.22)]"
          : "bg-stone-950 text-white shadow-[0_12px_28px_rgba(28,25,23,0.18)]",
        (props.disabled || isBusy) && "cursor-not-allowed opacity-50"
      )}
    >
      {isRecording ? <Square size={17} /> : <Mic size={18} />}
      {label}
    </button>
  );
}
