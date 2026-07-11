import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Eye, Mic, RotateCcw, Scissors, Square } from "lucide-react";
import type { ImportantDetail } from "@/lib/types/conversation";
import type { DraftCommitAction } from "@/lib/conversation/displayModeLifecycle";
import { useBrowserSpeechProvider } from "@/lib/speech/browserSpeechProvider";
import { isSpeechStartBusy } from "@/lib/speech/browserSpeechLifecycle";
import { useMediaRecorderTranscriptionProvider } from "@/lib/speech/mediaRecorderTranscriptionProvider";
import { applyVoiceDictationText, clearVoiceDictationText } from "@/lib/speech/dictationText";
import { isMobileBrowser } from "@/lib/platform/mobile";
import type { TtsProvider } from "@/lib/tts/types";
import { highlightImportantText } from "@/lib/utils";
import { AudioPlayerButton } from "@/components/audio/AudioPlayerButton";

const noopSubscribe = () => () => {};

function useIsMobileBrowser() {
  return useSyncExternalStore(noopSubscribe, isMobileBrowser, () => false);
}

export function ReplyCard(props: {
  spanish: string;
  chinese: string;
  english?: string;
  source?: string;
  details?: ImportantDetail[];
  tts: TtsProvider;
  onShow: (text: string) => void;
  onCommit?: (action: DraftCommitAction) => void;
  onShorter?: () => void;
  onRegenerate?: () => void;
  onUpdateIntent?: (params: { language: "zh-CN" | "en-US"; text: string }) => Promise<void>;
  isBusy?: boolean;
}) {
  const prepare = props.tts.prepare;
  const editSpeech = useBrowserSpeechProvider("zh-CN");
  const mobileEditSpeech = useMediaRecorderTranscriptionProvider("zh-CN");
  const {
    status: mobileEditSpeechStatus,
    transcript: mobileEditSpeechTranscript,
    error: mobileEditSpeechError,
    startRecording: startMobileEditRecording,
    stopRecording: stopMobileEditRecording,
    reset: resetMobileEditSpeech,
    consumeTranscript: consumeMobileEditTranscript,
  } = mobileEditSpeech;
  const useMobileSpeechFallback = useIsMobileBrowser();
  const [editMode, setEditMode] = useState<"zh-CN" | "en-US" | null>(null);
  const [editText, setEditText] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [commitNotice, setCommitNotice] = useState("");
  const [showEnglish, setShowEnglish] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const hasAppliedVoiceTextRef = useRef(false);
  const editSpeechFinalText = editSpeech.finalText;
  const mobileEditSpeechBusy =
    mobileEditSpeechStatus === "starting" ||
    mobileEditSpeechStatus === "recording" ||
    mobileEditSpeechStatus === "transcribing";
  const editSpeechBusy = useMobileSpeechFallback ? mobileEditSpeechBusy : isSpeechStartBusy(editSpeech.status);
  const mobileEditButtonState =
    mobileEditSpeechStatus === "starting" ||
    mobileEditSpeechStatus === "recording" ||
    mobileEditSpeechStatus === "transcribing"
      ? mobileEditSpeechStatus
      : "idle";

  useEffect(() => {
    if (props.spanish) {
      void prepare(props.spanish);
    }
  }, [prepare, props.spanish]);

  useEffect(() => {
    if (editMode !== "zh-CN" || !editSpeechFinalText) return;
    const committedText = editSpeech.consumeFinalText();
    if (!committedText) return;
    setEditText((currentText) =>
      applyVoiceDictationText({
        currentText,
        committedText,
        hasAppliedVoiceText: hasAppliedVoiceTextRef.current,
      })
    );
    hasAppliedVoiceTextRef.current = true;
  }, [editMode, editSpeech, editSpeechFinalText]);

  useEffect(() => {
    if (!useMobileSpeechFallback || editMode !== "zh-CN" || !mobileEditSpeechTranscript) return;
    const committedText = consumeMobileEditTranscript();
    if (!committedText) return;
    setEditText((currentText) =>
      applyVoiceDictationText({
        currentText,
        committedText,
        hasAppliedVoiceText: hasAppliedVoiceTextRef.current,
      })
    );
    hasAppliedVoiceTextRef.current = true;
  }, [consumeMobileEditTranscript, editMode, mobileEditSpeechTranscript, useMobileSpeechFallback]);

  useEffect(() => {
    return () => {
      resetMobileEditSpeech();
    };
  }, [resetMobileEditSpeech]);

  if (!props.spanish) return null;

  const openEditor = (language: "zh-CN" | "en-US") => {
    resetMobileEditSpeech();
    editSpeech.cancel();
    hasAppliedVoiceTextRef.current = false;
    setEditMode(language);
    setEditText(language === "zh-CN" ? props.chinese : props.english || "");
    setUpdateError(null);
  };

  const startVoiceEdit = () => {
    hasAppliedVoiceTextRef.current = false;
    if (useMobileSpeechFallback) {
      void startMobileEditRecording();
      return;
    }
    editSpeech.clearFinalText();
    editSpeech.start();
  };

  const stopVoiceEdit = () => {
    if (useMobileSpeechFallback) {
      stopMobileEditRecording();
      return;
    }
    editSpeech.stop();
  };

  const clearEditSuggestion = () => {
    resetMobileEditSpeech();
    editSpeech.cancel();
    hasAppliedVoiceTextRef.current = false;
    setEditText(clearVoiceDictationText());
  };

  const closeEditor = () => {
    resetMobileEditSpeech();
    editSpeech.cancel();
    hasAppliedVoiceTextRef.current = false;
    setEditMode(null);
    setEditText("");
    setUpdateError(null);
  };

  const submitUpdate = async () => {
    if (!editMode || !editText.trim() || !props.onUpdateIntent) return;
    setIsUpdating(true);
    setUpdateError(null);
    try {
      await props.onUpdateIntent({ language: editMode, text: editText.trim() });
      resetMobileEditSpeech();
      editSpeech.cancel();
      hasAppliedVoiceTextRef.current = false;
      setEditMode(null);
      setEditText("");
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : "更新失败，请重试。");
    } finally {
      setIsUpdating(false);
    }
  };

  const markCommitted = (action: DraftCommitAction) => {
    props.onCommit?.(action);
    setCommitNotice("已加入对话记录");
    window.setTimeout(() => setCommitNotice(""), 2200);
  };

  return (
    <section className="space-y-3 rounded-[20px] bg-white p-4 shadow-[0_1px_0_rgba(28,25,23,0.08),0_12px_28px_rgba(28,25,23,0.06)]">
      <p className="text-[25px] font-semibold leading-9 text-stone-950">
        {highlightImportantText(props.spanish).map((part, index) =>
          /[0-9$]/.test(part) ? (
            <mark key={`${part}-${index}`} className="rounded-md bg-amber-100 px-1 text-stone-950">
              {part}
            </mark>
          ) : (
            <span key={`${part}-${index}`}>{part}</span>
          )
        )}
      </p>

      <div className="flex flex-wrap gap-2">
        <AudioPlayerButton
          text={props.spanish}
          tts={props.tts}
          label="播放后听对方"
          onPlaybackEnd={() => markCommitted("played-then-listen")}
        />
        <AudioPlayerButton
          text={props.spanish}
          tts={props.tts}
          label="可以播放"
          variant="secondary"
          onPlaybackEnd={() => markCommitted("played")}
        />
        <button
          type="button"
          onClick={() => {
            props.onShow(props.spanish);
            markCommitted("shown");
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-stone-300 bg-white px-5 text-[15px] font-semibold text-stone-900"
        >
          <Eye size={18} />
          给对方看
        </button>
      </div>

      {commitNotice ? (
        <p className="rounded-[12px] bg-emerald-50 px-3 py-2 text-[13px] font-medium text-emerald-800">
          {commitNotice}
        </p>
      ) : null}

      {props.chinese ? (
        <p className="whitespace-pre-wrap text-[16px] leading-7 text-stone-600">{props.chinese}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-stone-500">
        {props.english ? (
          <button type="button" onClick={() => setShowEnglish((value) => !value)} className="hover:text-stone-800">
            English
          </button>
        ) : null}
        {props.english && props.onUpdateIntent ? <span className="text-stone-300">·</span> : null}
        {props.onUpdateIntent ? (
          <button type="button" onClick={() => openEditor("zh-CN")} className="hover:text-stone-800">
            修改
          </button>
        ) : null}
        {(props.english || props.onUpdateIntent) ? <span className="text-stone-300">·</span> : null}
        <button type="button" onClick={() => setShowMore((value) => !value)} className="hover:text-stone-800">
          更多
        </button>
      </div>

      {showEnglish && props.english ? (
        <div className="space-y-2">
          <p className="whitespace-pre-wrap text-[14px] leading-6 text-stone-500">{props.english}</p>
          {props.onUpdateIntent ? (
            <button type="button" onClick={() => openEditor("en-US")} className="text-[13px] font-medium text-stone-500 underline underline-offset-2">
              Edit English
            </button>
          ) : null}
        </div>
      ) : null}

      {showMore ? (
        <div className="space-y-3 rounded-[14px] bg-stone-50 px-3 py-3">
          <div className="flex flex-wrap gap-2">
            {props.onCommit ? (
              <button
                type="button"
                onClick={() => markCommitted("confirmed")}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)]"
              >
                <Check size={15} />
                我已经说了
              </button>
            ) : null}
            {props.onShorter ? (
              <button
                type="button"
                disabled={props.isBusy}
                onClick={props.onShorter}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)] disabled:opacity-50"
              >
                <Scissors size={15} />
                更短
              </button>
            ) : null}
            {props.onRegenerate ? (
              <button
                type="button"
                disabled={props.isBusy}
                onClick={props.onRegenerate}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)] disabled:opacity-50"
              >
                <RotateCcw size={15} />
                重新生成
              </button>
            ) : null}
            {props.source ? (
              <button
                type="button"
                onClick={() => setShowSource((value) => !value)}
                className="min-h-10 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)]"
              >
                查看原始输入
              </button>
            ) : null}
          </div>
          {props.details?.length ? (
            <p className="text-[12px] leading-5 text-stone-500">
              {props.details.map((detail) => detail.value).join(" · ")}
            </p>
          ) : null}
          {showSource && props.source ? (
            <p className="whitespace-pre-wrap rounded-[12px] bg-white px-3 py-2 text-[13px] leading-6 text-stone-600">
              {props.source}
            </p>
          ) : null}
        </div>
      ) : null}

      {editMode ? (
        <div className="space-y-3 rounded-[16px] border border-amber-200 bg-amber-50 p-3">
          <div>
            <p className="text-[13px] font-semibold text-amber-950">
              {editMode === "zh-CN" ? "修改中文意图" : "Edit English intent"}
            </p>
            <p className="mt-1 text-[12px] leading-5 text-amber-800">
              {editMode === "zh-CN"
                ? "这段中文会作为唯一权威意图，点击后才会重新生成三语。"
                : "This English text will be the only authoritative intent. AI runs only after Update reply."}
            </p>
          </div>
          <textarea
            value={editText}
            onChange={(event) => setEditText(event.target.value)}
            rows={4}
            className="w-full resize-none rounded-[14px] border border-amber-200 bg-white px-3 py-2 text-[15px] leading-6 text-stone-950 outline-none focus:border-amber-400"
          />
          {editMode === "zh-CN" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isUpdating || mobileEditButtonState === "starting" || mobileEditButtonState === "transcribing"}
                onClick={editSpeechBusy ? stopVoiceEdit : startVoiceEdit}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)] disabled:opacity-50"
              >
                {mobileEditButtonState === "recording" || (!useMobileSpeechFallback && editSpeechBusy) ? (
                  <Square size={15} />
                ) : (
                  <Mic size={15} />
                )}
                {useMobileSpeechFallback && mobileEditButtonState === "starting"
                  ? "正在打开麦克风…"
                  : useMobileSpeechFallback && mobileEditButtonState === "transcribing"
                    ? "正在转写…"
                    : editSpeechBusy
                      ? "停止"
                      : "语音修改"}
              </button>
              {!useMobileSpeechFallback && editSpeech.status === "listening" ? (
                <span className="text-[13px] font-medium text-amber-900">正在听…</span>
              ) : null}
              {useMobileSpeechFallback && mobileEditSpeechStatus === "recording" ? (
                <span className="text-[13px] font-medium text-amber-900">正在录音，点停止后显示文字</span>
              ) : null}
              {useMobileSpeechFallback && mobileEditSpeechError ? (
                <span className="text-[13px] leading-5 text-red-700">{mobileEditSpeechError}</span>
              ) : null}
              {!useMobileSpeechFallback && editSpeech.error ? (
                <span className="text-[13px] leading-5 text-red-700">{editSpeech.error}</span>
              ) : null}
              <button
                type="button"
                disabled={isUpdating}
                onClick={clearEditSuggestion}
                className="inline-flex min-h-10 items-center rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)] disabled:opacity-50"
              >
                清空建议
              </button>
            </div>
          ) : null}
          {updateError ? (
            <p className="rounded-[12px] bg-red-50 px-3 py-2 text-[13px] leading-5 text-red-800">
              {updateError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isUpdating || !editText.trim()}
              onClick={submitUpdate}
              className="min-h-11 rounded-full bg-stone-950 px-4 text-[14px] font-semibold text-white disabled:opacity-50"
            >
              {isUpdating
                ? editMode === "zh-CN" ? "正在更新回答" : "Updating reply"
                : editMode === "zh-CN" ? "更新回答" : "Update reply"}
            </button>
            <button
              type="button"
              disabled={isUpdating}
              onClick={closeEditor}
              className="min-h-11 rounded-full border border-stone-300 bg-white px-4 text-[14px] font-semibold text-stone-800 disabled:opacity-50"
            >
              取消
            </button>
          </div>
        </div>
      ) : null}

    </section>
  );
}
