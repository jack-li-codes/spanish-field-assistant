"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Send } from "lucide-react";
import { generateSpanish } from "@/lib/ai/generateSpanish";
import { appendCommittedTranscript, isSpeechStartBusy } from "@/lib/speech/browserSpeechLifecycle";
import { useBrowserSpeechProvider } from "@/lib/speech/browserSpeechProvider";
import type {
  ConversationMessageSource,
  ConversationTurn,
  CurrentDraftReply,
  GenerateSpanishResult,
  LanguageCode,
} from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";
import type { TtsProvider } from "@/lib/tts/types";
import { createTurnId } from "@/lib/utils";
import { RecordButton } from "@/components/audio/RecordButton";
import { SpeechStatus } from "@/components/audio/SpeechStatus";
import { ReplyCard } from "@/components/conversation/ReplyCard";
import { TranscriptEditor } from "@/components/conversation/TranscriptEditor";

function detectInputLanguage(text: string): LanguageCode {
  return /[\u3400-\u9fff]/.test(text) ? "zh-CN" : "en-US";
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
  onCommitDraft: (source: Extract<ConversationMessageSource, "played" | "shown" | "confirmed">) => void;
  tts: TtsProvider;
}) {
  const speech = useBrowserSpeechProvider(detectInputLanguage(props.draft || "我想说"));
  const [result, setResult] = useState<GenerateSpanishResult | null>(() => getPersistedResult(props.draftReply, props.draft));
  const [sourceText, setSourceText] = useState(props.draftReply?.sourceText || "");
  const [currentTurnId, setCurrentTurnId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [microphonePermission, setMicrophonePermission] = useState<PermissionState | "unknown">("unknown");
  const draftRef = useRef(props.draft);
  const isDirty = Boolean(result && props.draft.trim() !== sourceText.trim());
  const propOnDraftChange = props.onDraftChange;
  const onDraftChange = useCallback(
    (value: string) => {
      draftRef.current = value;
      propOnDraftChange(value);
    },
    [propOnDraftChange]
  );
  const speechFinalText = speech.finalText;
  const speechBusy = isSpeechStartBusy(speech.status);

  useEffect(() => {
    draftRef.current = props.draft;
  }, [props.draft]);

  useEffect(() => {
    if (!navigator.permissions?.query) return;
    let permissionStatus: PermissionStatus | null = null;
    let canceled = false;

    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((status) => {
        if (canceled) return;
        permissionStatus = status;
        setMicrophonePermission(status.state);
        status.onchange = () => setMicrophonePermission(status.state);
      })
      .catch(() => {
        if (!canceled) setMicrophonePermission("unknown");
      });

    return () => {
      canceled = true;
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, []);

  useEffect(() => {
    if (!speechFinalText) return;
    const committedText = speech.consumeFinalText();
    if (!committedText) return;
    const next = appendCommittedTranscript(draftRef.current, committedText);
    draftRef.current = next;
    onDraftChange(next);
  }, [onDraftChange, speech, speechFinalText]);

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
    <section className="space-y-4 rounded-[24px] bg-white p-4 shadow-[0_1px_0_rgba(28,25,23,0.08),0_16px_34px_rgba(28,25,23,0.07)]">
      <div>
        <p className="text-[13px] font-semibold text-emerald-700">我来说</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <RecordButton
          isListening={speechBusy}
          onStart={speech.start}
          onStop={speech.stop}
          disabled={isGenerating && !speechBusy}
        />
        <button
          type="button"
          onClick={speech.start}
          disabled={isGenerating || speechBusy}
          className="min-h-12 rounded-full border border-stone-300 px-4 text-[14px] font-semibold text-stone-800 disabled:opacity-50"
        >
          继续补充
        </button>
        <button
          type="button"
          onClick={() => {
            speech.cancel();
            props.tts.clear();
            onDraftChange("");
            setResult(null);
            setSourceText("");
            props.onClearDraftReply();
          }}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-full bg-stone-100 px-4 text-[14px] font-semibold text-stone-700"
        >
          <Eraser size={16} />
          清空重说
        </button>
      </div>

      <SpeechStatus status={speech.status} error={speech.error} />
      {speech.status === "idle" ? (
        <p className="text-[13px] leading-5 text-stone-500">
          {microphonePermission === "granted" ? "麦克风已允许，点击录音开始" : "点击录音后将请求麦克风权限"}
        </p>
      ) : null}
      {speech.partialText ? (
        <p className="rounded-[14px] bg-emerald-50 px-3 py-2 text-[14px] leading-6 text-emerald-900">
          {speech.partialText}
        </p>
      ) : null}

      <TranscriptEditor
        label="草稿"
        value={props.draft}
        placeholder="可以直接打字，也可以先用中文或英文说一段比较乱的话。"
        onChange={onDraftChange}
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
