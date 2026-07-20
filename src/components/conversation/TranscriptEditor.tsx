"use client";

import { useEffect, useRef } from "react";

export function TranscriptEditor(props: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
  focusSignal?: number;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 168)}px`;
  }, [props.value]);

  useEffect(() => {
    if (!props.focusSignal) return;
    textareaRef.current?.focus();
  }, [props.focusSignal]);

  return (
    <label className="block">
      <span className={props.hideLabel ? "sr-only" : "text-[13px] font-medium text-stone-600"}>{props.label}</span>
      <textarea
        ref={textareaRef}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        placeholder={props.placeholder}
        rows={2}
        className={`${props.hideLabel ? "" : "mt-2"} max-h-40 min-h-14 w-full resize-none overflow-y-auto rounded-[16px] border border-stone-200 bg-stone-50 px-4 py-3 text-[16px] leading-7 text-stone-950 outline-none transition focus:border-stone-400 focus:bg-white`}
      />
    </label>
  );
}
