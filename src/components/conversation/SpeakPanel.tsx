"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Eraser, Send } from "lucide-react";
import { generateSpanish } from "@/lib/ai/generateSpanish";
import { appendCommittedTranscript, isSpeechStartBusy } from "@/lib/speech/browserSpeechLifecycle";
import { useBrowserSpeechProvider } from "@/lib/speech/browserSpeechProvider";
import { useMediaRecorderTranscriptionProvider } from "@/lib/speech/mediaRecorderTranscriptionProvider";
import { isMobileBrowser } from "@/lib/platform/mobile";
import type {
  ConversationTurn,
  CurrentDraftReply,
  GenerateSpanishResult,
  LanguageCode,
} from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";
import type { DraftCommitAction } from "@/lib/conversation/displayModeLifecycle";
import type { TtsProvider } from "@/lib/tts/types";
import { createTurnId } from "@/lib/utils";
import { RecordButton } from "@/components/audio/RecordButton";
import { SpeechStatus } from "@/components/audio/SpeechStatus";
import { ReplyCard } from "@/components/conversation/ReplyCard";
import { TranscriptEditor } from "@/components/conversation/TranscriptEditor";

const noopSubscribe = () => () => {};

function useIsMobileBrowser() {
  return useSyncExternalStore(noopSubscribe, isMobileBrowser, () => false);
}

function detectInputLanguage(text: string): LanguageCode {
  if (/[A-Za-z]/.test(text) && !/[\u3400-\u9fff]/.test(text)) return "en-US";
  return "zh-CN";
}

const TELCEL_QUICK_QUESTIONS = [
  "新号码现在是什么状态？",
  "可以用护照复印件或照片吗？",
  "可以查询 4414 的认证资料吗？",
  "会影响 4414 号码吗？",
  "新号码的数据套餐生效了吗？",
  "可以现场帮忙重新认证吗？",
  "如果不能解决，可以建立 ticket 吗？",
];

function getPersistedResult(draftReply: CurrentDraftReply | undefined, draft: string): GenerateSpanishResult | null {
  if (!draftReply?.spanish || draftReply.sourceText?.trim() !== draft.trim()) return null;
  return {
    spanish: draftReply.spanish,
    chineseBackTranslation: draftReply.chinese,
    englishTranslation: draftReply.english,
    importantDetails: draftReply.importantDetails || [],
  };
}

export function SpeakPanel(props: {
  scenarioId: string;
  scenario: Scenario;
  draft: string;
  draftReply?: CurrentDraftReply;
  onDraftChange: (value: string) => void;
  onDraftReply: (reply: {
    spanish: string;
    chinese: string;
    english: string;
    id?: string;
    sourceText?: string;
    importantDetails?: GenerateSpanishResult["importantDetails"];
  }) => void;
  onClearDraftReply: () => void;
  onUpdateTurn: (turnId: string, next: Partial<ConversationTurn>) => void;
  onShow: (text: string) => void;
  onCommitDraft: (action: DraftCommitAction) => void;
  tts: TtsProvider;
  reuseRequest?: {
    id: number;
    text: string;
  } | null;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const speech = useBrowserSpeechProvider(detectInputLanguage(props.draft || "我想说"));
  const [mobileSpeechLanguage, setMobileSpeechLanguage] = useState<LanguageCode>("zh-CN");
  const mobileSpeech = useMediaRecorderTranscriptionProvider(mobileSpeechLanguage);
  const useMobileSpeechFallback = useIsMobileBrowser();
  const [mobileStartRequestId, setMobileStartRequestId] = useState(0);
  const lastStartedMobileRequestIdRef = useRef(0);
  const [result, setResult] = useState<GenerateSpanishResult | null>(() => getPersistedResult(props.draftReply, props.draft));
  const [sourceText, setSourceText] = useState(props.draftReply?.sourceText || "");
  const [currentTurnId, setCurrentTurnId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(props.draft);
  const lastReuseRequestIdRef = useRef<number | null>(null);
  const isDirty = Boolean(result && props.draft.trim() !== sourceText.trim());
  const propOnDraftChange = props.onDraftChange;
  const propOnClearDraftReply = props.onClearDraftReply;
  const reuseRequest = props.reuseRequest;
  const tts = props.tts;
  const onDraftChange = useCallback(
    (value: string) => {
      draftRef.current = value;
      propOnDraftChange(value);
    },
    [propOnDraftChange]
  );
  const speechFinalText = speech.finalText;
  const mobileSpeechBusy =
    mobileSpeech.status === "starting" || mobileSpeech.status === "recording" || mobileSpeech.status === "transcribing";
  const mobileRecordButtonState =
    mobileSpeech.status === "starting" || mobileSpeech.status === "recording" || mobileSpeech.status === "transcribing"
      ? mobileSpeech.status
      : "idle";
  const speechBusy = useMobileSpeechFallback ? mobileSpeechBusy : isSpeechStartBusy(speech.status);

  const requestMobileSpeechStart = useCallback(() => {
    setMobileSpeechLanguage(detectInputLanguage(draftRef.current || "我想说"));
    setMobileStartRequestId((current) => current + 1);
  }, []);

  const startSpeech = useCallback(() => {
    if (useMobileSpeechFallback) {
      requestMobileSpeechStart();
      return;
    }
    speech.start();
  }, [requestMobileSpeechStart, speech, useMobileSpeechFallback]);

  const stopSpeech = useCallback(() => {
    if (useMobileSpeechFallback) {
      mobileSpeech.stopRecording();
      return;
    }
    speech.stop();
  }, [mobileSpeech, speech, useMobileSpeechFallback]);

  const clearAndReset = useCallback(() => {
    mobileSpeech.reset();
    speech.cancel();
    props.tts.clear();
    onDraftChange("");
    setResult(null);
    setSourceText("");
    props.onClearDraftReply();
  }, [mobileSpeech, onDraftChange, props, speech]);

  useEffect(() => {
    draftRef.current = props.draft;
  }, [props.draft]);

  useEffect(() => {
    if (!reuseRequest) return;
    if (lastReuseRequestIdRef.current === reuseRequest.id) return;
    lastReuseRequestIdRef.current = reuseRequest.id;
    tts.stop();
    draftRef.current = reuseRequest.text;
    onDraftChange(reuseRequest.text);
    setResult(null);
    setSourceText("");
    setCurrentTurnId(null);
    setError(null);
    propOnClearDraftReply();
    window.requestAnimationFrame(() => {
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [onDraftChange, propOnClearDraftReply, reuseRequest, tts]);

  useEffect(() => {
    if (!speechFinalText) return;
    const committedText = speech.consumeFinalText();
    if (!committedText) return;
    const next = appendCommittedTranscript(draftRef.current, committedText);
    draftRef.current = next;
    onDraftChange(next);
  }, [onDraftChange, speech, speechFinalText]);

  useEffect(() => {
    if (!useMobileSpeechFallback || mobileStartRequestId === lastStartedMobileRequestIdRef.current) return;
    lastStartedMobileRequestIdRef.current = mobileStartRequestId;
    void mobileSpeech.startRecording();
  }, [mobileSpeech, mobileStartRequestId, useMobileSpeechFallback]);

  useEffect(() => {
    if (!useMobileSpeechFallback || !mobileSpeech.transcript) return;
    const committedText = mobileSpeech.consumeTranscript();
    if (!committedText) return;
    const next = appendCommittedTranscript(draftRef.current, committedText);
    draftRef.current = next;
    onDraftChange(next);
  }, [mobileSpeech, mobileSpeech.transcript, onDraftChange, useMobileSpeechFallback]);

  async function runGenerate(variant: "normal" | "shorter" = "normal") {
    const confirmed = props.draft.trim();
    if (!confirmed || isGenerating) return;

    setError(null);
    setIsGenerating(true);
    setSourceText(confirmed);
    props.tts.stop();

    try {
      const next = await generateSpanish({
        sourceText: confirmed,
        scenarioId: props.scenarioId,
        scenario: props.scenario,
        variant,
      });
      setResult(next);
      const turnId = createTurnId("speak");
      setCurrentTurnId(turnId);
      props.onDraftReply({
        id: turnId,
        spanish: next.spanish,
        chinese: next.chineseBackTranslation,
        english: next.englishTranslation,
        sourceText: confirmed,
        importantDetails: next.importantDetails,
      });
    } catch (generateError) {
      setError(generateError instanceof Error ? generateError.message : "生成失败，请稍后重试。");
    } finally {
      setIsGenerating(false);
    }
  }

  async function updateReplyFromIntent(params: { language: "zh-CN" | "en-US"; text: string }) {
    props.tts.stop();
    const next = await generateSpanish({
      sourceText: params.text,
      scenarioId: props.scenarioId,
      scenario: props.scenario,
      intentLanguage: params.language,
    });

    setResult(next);
    props.onDraftReply({
      id: currentTurnId || undefined,
      spanish: next.spanish,
      chinese: next.chineseBackTranslation,
      english: next.englishTranslation,
      sourceText: sourceText || props.draft,
      importantDetails: next.importantDetails,
    });

    if (currentTurnId) {
      props.onUpdateTurn(currentTurnId, {
        sourceLanguage: params.language,
        editedSourceText: params.text,
        spanishText: next.spanish,
        chineseText: next.chineseBackTranslation,
        englishText: next.englishTranslation,
        finalReply: {
          spanish: next.spanish,
          chinese: next.chineseBackTranslation,
          english: next.englishTranslation,
        },
        importantDetails: next.importantDetails,
      });
    }
  }

  return (
    <section ref={sectionRef} className="space-y-4 rounded-[24px] bg-white p-5 shadow-[0_1px_0_rgba(28,25,23,0.08),0_16px_34px_rgba(28,25,23,0.07)] sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <RecordButton
          isListening={speechBusy}
          state={useMobileSpeechFallback ? mobileRecordButtonState : undefined}
          onStart={startSpeech}
          onStop={stopSpeech}
          disabled={isGenerating && !speechBusy}
        />
        <button
          type="button"
          onClick={startSpeech}
          disabled={isGenerating || speechBusy}
          className="min-h-12 rounded-full border border-stone-300 px-4 text-[14px] font-semibold text-stone-800 disabled:opacity-50"
        >
          继续补充
        </button>
        <button
          type="button"
          onClick={clearAndReset}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-full bg-stone-100 px-4 text-[14px] font-semibold text-stone-700"
        >
          <Eraser size={16} />
          清空重说
        </button>
      </div>

      {!useMobileSpeechFallback && speech.status !== "idle" ? <SpeechStatus status={speech.status} error={speech.error} /> : null}
      {useMobileSpeechFallback && mobileSpeech.status === "starting" ? (
        <div className="text-[13px] leading-5 text-stone-500">
          <span className="font-medium text-stone-700">正在打开麦克风…</span>
        </div>
      ) : null}
      {useMobileSpeechFallback && mobileSpeech.status === "recording" ? (
        <div className="text-[13px] leading-5 text-stone-500">
          <span className="font-medium text-stone-700">正在录音，点停止后显示文字</span>
        </div>
      ) : null}
      {useMobileSpeechFallback && mobileSpeech.status === "transcribing" ? (
        <div className="text-[13px] leading-5 text-stone-500">
          <span className="font-medium text-stone-700">正在转写…</span>
        </div>
      ) : null}
      {useMobileSpeechFallback && mobileSpeech.error ? (
        <p className="rounded-[14px] bg-amber-50 px-3 py-2 text-[14px] leading-6 text-amber-900">{mobileSpeech.error}</p>
      ) : null}
      {!useMobileSpeechFallback && speech.partialText ? (
        <p className="rounded-[14px] bg-emerald-50 px-3 py-2 text-[14px] leading-6 text-emerald-900">
          {speech.partialText}
        </p>
      ) : null}

      <TranscriptEditor
        label="草稿"
        value={props.draft}
        placeholder="说中文，我帮你变成西班牙语"
        onChange={onDraftChange}
        hideLabel
        focusSignal={reuseRequest?.id}
      />

      {props.scenario.id === "jack-telcel" ? (
        <details className="rounded-[14px] bg-stone-50 px-3 py-2">
          <summary className="cursor-pointer text-[13px] font-semibold text-stone-600">常用问题</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {TELCEL_QUICK_QUESTIONS.map((question) => (
              <button
                key={question}
                type="button"
                onClick={() => onDraftChange(question)}
                className="min-h-10 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700 shadow-[0_1px_0_rgba(28,25,23,0.08)]"
              >
                {question}
              </button>
            ))}
          </div>
        </details>
      ) : null}

      {isDirty ? (
        <p className="rounded-[14px] bg-amber-50 px-3 py-2 text-[13px] leading-5 text-amber-900">
          已修改，需重新生成西班牙语。
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!props.draft.trim() || isGenerating || speechBusy}
          onClick={() => runGenerate("normal")}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Send size={17} />
          {speechBusy ? "请先停止录音" : isGenerating ? "正在生成西班牙语" : "生成西班牙语"}
        </button>
      </div>

      {error ? <p className="rounded-[14px] bg-red-50 px-3 py-2 text-[14px] text-red-800">{error}</p> : null}

      <ReplyCard
        spanish={!isDirty ? result?.spanish || "" : ""}
        chinese={!isDirty ? result?.chineseBackTranslation || "" : ""}
        english={!isDirty ? result?.englishTranslation : undefined}
        source={sourceText}
        details={!isDirty ? result?.importantDetails : undefined}
        tts={props.tts}
        onShow={props.onShow}
        onShorter={() => runGenerate("shorter")}
        onRegenerate={() => runGenerate("normal")}
        onUpdateIntent={updateReplyFromIntent}
        onCommit={props.onCommitDraft}
        isBusy={isGenerating}
      />
    </section>
  );
}
