"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Languages, RotateCcw } from "lucide-react";
import { generateSpanish } from "@/lib/ai/generateSpanish";
import { interpretSpanish } from "@/lib/ai/interpretSpanish";
import {
  appendCommittedTranscript,
  getNextListenSessionKey,
  isSpeechStartBusy,
} from "@/lib/speech/browserSpeechLifecycle";
import {
  getMobileTranscriptFallbackText,
  getMobileTranscriptTextareaUpdate,
} from "@/lib/speech/mediaRecorderTranscriptionLifecycle";
import { useBrowserSpeechProvider } from "@/lib/speech/browserSpeechProvider";
import {
  useMediaRecorderTranscriptionProvider,
  type MediaRecorderTranscriptionProvider,
} from "@/lib/speech/mediaRecorderTranscriptionProvider";
import type { SpeechInputProvider } from "@/lib/speech/types";
import { isMobileBrowser } from "@/lib/platform/mobile";
import type { ConversationMessage, ConversationTurn, InterpretSpanishResult } from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";
import type { DraftCommitAction } from "@/lib/conversation/displayModeLifecycle";
import type { TtsProvider } from "@/lib/tts/types";
import { createTurnId } from "@/lib/utils";
import { RecordButton } from "@/components/audio/RecordButton";
import { SpeechStatus } from "@/components/audio/SpeechStatus";
import { ReplyCard } from "@/components/conversation/ReplyCard";
import { TranscriptEditor } from "@/components/conversation/TranscriptEditor";

const noopSubscribe = () => () => {};
const APP_DEBUG_VERSION = "mobile-transcript-visible-2026-07-09-2";

type ListenTextareaDebug = {
  lastMobileTranscriptionText: string;
  transcriptionTextWasWrittenToTextarea: boolean;
  textareaSetterCalledAt: number | null;
  lastTextareaClearAt: number | null;
};

function useIsMobileBrowser() {
  return useSyncExternalStore(noopSubscribe, isMobileBrowser, () => false);
}

type ListenPanelProps = {
  scenarioId: string;
  scenario: Scenario;
  draft: string;
  recentTurns: ConversationTurn[];
  onDraftChange: (value: string) => void;
  onOtherMessage: (message: ConversationMessage) => void;
  onDraftReply: (reply: { spanish: string; chinese: string; english: string; id?: string }) => void;
  onClearDraftReply: () => void;
  onUpdateTurn: (turnId: string, next: Partial<ConversationTurn>) => void;
  onShow: (text: string) => void;
  onCommitDraft: (action: DraftCommitAction) => void;
  tts: TtsProvider;
  debugSpeech?: boolean;
};

export function ListenPanel(props: ListenPanelProps) {
  const [listenSessionKey, setListenSessionKey] = useState(0);

  const restartListenSession = useCallback(() => {
    setListenSessionKey((current) => getNextListenSessionKey(current));
  }, []);

  return (
    <ListenPanelRound
      key={listenSessionKey}
      {...props}
      debugSpeechEnabled={Boolean(props.debugSpeech)}
      listenSessionKey={listenSessionKey}
      onRestartListenSession={restartListenSession}
    />
  );
}

function ListenPanelRound(
  props: ListenPanelProps & {
    debugSpeechEnabled: boolean;
    listenSessionKey: number;
    onRestartListenSession: () => void;
  }
) {
  const speech = useBrowserSpeechProvider("es-MX", { startTimeoutMs: 2_000 });
  const mobileSpeech = useMediaRecorderTranscriptionProvider("es-MX");
  const useMobileSpeechFallback = useIsMobileBrowser();
  const [result, setResult] = useState<InterpretSpanishResult | null>(null);
  const [currentTurnId, setCurrentTurnId] = useState<string | null>(null);
  const [isInterpreting, setIsInterpreting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visibleDraft, setVisibleDraft] = useState(props.draft);
  const [textareaDebug, setTextareaDebug] = useState<ListenTextareaDebug>({
    lastMobileTranscriptionText: "",
    transcriptionTextWasWrittenToTextarea: false,
    textareaSetterCalledAt: null,
    lastTextareaClearAt: null,
  });
  const draftRef = useRef(props.draft);
  const lastLocalDraftWriteAtRef = useRef(0);
  const propOnDraftChange = props.onDraftChange;
  const onDraftChange = useCallback(
    (value: string) => {
      lastLocalDraftWriteAtRef.current = Date.now();
      draftRef.current = value;
      setVisibleDraft(value);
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
  const onClearDraftReply = props.onClearDraftReply;
  const onRestartListenSession = props.onRestartListenSession;

  const resetListenRound = useCallback(() => {
    if (useMobileSpeechFallback) {
      mobileSpeech.reset();
    } else {
      speech.reset();
      onRestartListenSession();
    }
    onDraftChange("");
    setTextareaDebug((current) => ({
      ...current,
      lastMobileTranscriptionText: "",
      transcriptionTextWasWrittenToTextarea: false,
      textareaSetterCalledAt: null,
      lastTextareaClearAt: Date.now(),
    }));
    setResult(null);
    setCurrentTurnId(null);
    setError(null);
    onClearDraftReply();
  }, [mobileSpeech, onClearDraftReply, onDraftChange, onRestartListenSession, speech, useMobileSpeechFallback]);

  const startListenRound = useCallback(() => {
    if (useMobileSpeechFallback) {
      void mobileSpeech.startRecording();
      return;
    }
    speech.reset();
    speech.start();
  }, [mobileSpeech, speech, useMobileSpeechFallback]);

  const stopListenRound = useCallback(() => {
    if (useMobileSpeechFallback) {
      mobileSpeech.stopRecording();
      return;
    }
    speech.stop();
  }, [mobileSpeech, speech, useMobileSpeechFallback]);

  useEffect(() => {
    if (props.draft === "" && draftRef.current) {
      setTextareaDebug((current) => ({
        ...current,
        lastTextareaClearAt: Date.now(),
      }));
    }
    const syncScheduledAt = Date.now();
    const syncDraft = props.draft;
    const syncTimer = window.setTimeout(() => {
      if (lastLocalDraftWriteAtRef.current > syncScheduledAt && draftRef.current !== syncDraft) return;
      draftRef.current = syncDraft;
      setVisibleDraft(syncDraft);
    }, 0);
    return () => window.clearTimeout(syncTimer);
  }, [props.draft]);

  useEffect(() => {
    if (!speechFinalText) return;
    const committedText = speech.consumeFinalText();
    if (!committedText) return;
    const nextText = appendCommittedTranscript(draftRef.current, committedText);
    draftRef.current = nextText;
    if (process.env.NODE_ENV === "development") {
      console.debug("[perf] speech final", Date.now());
    }
    onDraftChange(nextText);
    speech.reset();
    void runInterpret("normal", nextText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speechFinalText]);

  useEffect(() => {
    if (!useMobileSpeechFallback || !mobileSpeech.transcript) return;
    const committedText = mobileSpeech.consumeTranscript();
    if (!committedText) return;
    const fallbackText = getMobileTranscriptFallbackText(committedText);
    const next = getMobileTranscriptTextareaUpdate({
      currentDraft: draftRef.current,
      transcript: fallbackText,
      now: Date.now(),
      debugSpeechEnabled: props.debugSpeechEnabled,
    });
    setTextareaDebug((current) => ({
      ...current,
      ...next.debug,
    }));
    draftRef.current = next.nextDraft;
    onDraftChange(next.nextDraft);
    if (next.shouldInterpret) {
      void runInterpret("normal", next.nextDraft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobileSpeech.transcript, useMobileSpeechFallback]);

  async function runInterpret(variant: "normal" | "shorter" = "normal", overrideText?: string) {
    const spanishText = (overrideText || draftRef.current).trim();
    if (!spanishText || isInterpreting) return;

    setError(null);
    setIsInterpreting(true);
    if (process.env.NODE_ENV === "development") {
      console.debug("[perf] interpret request start", Date.now());
    }

    try {
      const next = await interpretSpanish({
        spanishText,
        scenarioId: props.scenarioId,
        scenario: props.scenario,
        recentTurns: props.recentTurns,
        variant,
      });
      if (process.env.NODE_ENV === "development") {
        console.debug("[perf] AI complete", Date.now());
      }
      setResult(next);
      if (process.env.NODE_ENV === "development") {
        window.requestAnimationFrame(() => console.debug("[perf] UI render complete", Date.now()));
      }
      const turnId = createTurnId("listen");
      setCurrentTurnId(turnId);
      const now = Date.now();
      props.onOtherMessage({
        id: createTurnId("other"),
        scenarioId: props.scenarioId,
        speaker: "other",
        spanishText: next.spanishOriginal || spanishText,
        chineseText: next.chineseMeaning,
        englishText: next.englishTranslation,
        intentSummary: next.intentSummary,
        createdAt: now,
        source: "speech",
      });
      props.onDraftReply({
        id: turnId,
        spanish: next.suggestedReply.spanish,
        chinese: next.suggestedReply.chinese,
        english: next.suggestedReply.english,
      });
    } catch (interpretError) {
      setError(interpretError instanceof Error ? interpretError.message : "理解失败，请稍后重试。");
    } finally {
      setIsInterpreting(false);
    }
  }

  async function updateReplyFromIntent(params: { language: "zh-CN" | "en-US"; text: string }) {
    const next = await generateSpanish({
      sourceText: params.text,
      scenarioId: props.scenarioId,
      scenario: props.scenario,
      intentLanguage: params.language,
    });

    setResult((current) => {
      if (!current) return current;
      return {
        ...current,
        suggestedReply: {
          spanish: next.spanish,
          chinese: next.chineseBackTranslation,
          english: next.englishTranslation,
        },
        importantDetails: next.importantDetails,
      };
    });
    props.onDraftReply({
      id: currentTurnId || undefined,
      spanish: next.spanish,
      chinese: next.chineseBackTranslation,
      english: next.englishTranslation,
    });

    if (currentTurnId) {
      props.onUpdateTurn(currentTurnId, {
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
    <section className="space-y-4 rounded-[24px] bg-white p-5 shadow-[0_1px_0_rgba(28,25,23,0.08),0_16px_34px_rgba(28,25,23,0.07)] sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <RecordButton
          isListening={speechBusy}
          state={useMobileSpeechFallback ? mobileRecordButtonState : undefined}
          onStart={startListenRound}
          onStop={stopListenRound}
          disabled={isInterpreting && !speechBusy}
        />
        <button
          type="button"
          onClick={resetListenRound}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-full bg-stone-100 px-4 text-[14px] font-semibold text-stone-700"
        >
          <RotateCcw size={16} />
          重新听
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
      {!useMobileSpeechFallback && speech.status === "idle" && speech.error ? (
        <p className="rounded-[14px] bg-amber-50 px-3 py-2 text-[14px] leading-6 text-amber-900">{speech.error}</p>
      ) : null}
      {useMobileSpeechFallback && mobileSpeech.error ? (
        <p className="rounded-[14px] bg-amber-50 px-3 py-2 text-[14px] leading-6 text-amber-900">{mobileSpeech.error}</p>
      ) : null}
      {props.debugSpeechEnabled ? (
        <ListenSpeechDebugPanel
          mobileSpeech={useMobileSpeechFallback ? mobileSpeech : undefined}
          speech={speech}
          textareaDebug={textareaDebug}
          textareaValue={visibleDraft}
          listenSessionKey={props.listenSessionKey}
        />
      ) : null}
      {!useMobileSpeechFallback && speech.partialText ? (
        <p className="rounded-[14px] bg-blue-50 px-3 py-2 text-[14px] leading-6 text-blue-900">
          {speech.partialText}
        </p>
      ) : null}
      {useMobileSpeechFallback && textareaDebug.lastMobileTranscriptionText ? (
        <div className="rounded-[14px] bg-blue-50 px-3 py-2 text-[14px] leading-6 text-blue-950">
          <p className="text-[12px] font-semibold text-blue-800">听到：</p>
          <p>{textareaDebug.lastMobileTranscriptionText}</p>
        </div>
      ) : null}

      <TranscriptEditor
        label="对方"
        value={visibleDraft}
        placeholder="听不清时也可以直接输入对方说的西班牙语。"
        onChange={onDraftChange}
        hideLabel
      />

      {visibleDraft.trim() ? (
        <button
          type="button"
          disabled={isInterpreting}
          onClick={() => runInterpret("normal")}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-stone-100 px-4 text-[14px] font-semibold text-stone-800 disabled:opacity-45"
        >
          <Languages size={16} />
          {isInterpreting ? "正在理解" : "重试"}
        </button>
      ) : null}

      {error ? <p className="rounded-[14px] bg-red-50 px-3 py-2 text-[14px] text-red-800">{error}</p> : null}

      {result ? (
        <div className="space-y-2 rounded-[18px] bg-blue-50 px-4 py-3">
          <p className="text-[13px] font-semibold text-blue-800">对方</p>
          <p className="text-[15px] leading-6 text-stone-800">{result.spanishOriginal}</p>
          <p className="text-[18px] leading-8 text-stone-950">{result.chineseMeaning}</p>
          <details className="text-[13px] text-stone-600">
            <summary className="cursor-pointer font-medium">English</summary>
            <p className="mt-2">{result.englishTranslation}</p>
          </details>
        </div>
      ) : null}

      <ReplyCard
        spanish={result?.suggestedReply.spanish || ""}
        chinese={result?.suggestedReply.chinese || ""}
        english={result?.suggestedReply.english}
        details={result?.importantDetails}
        tts={props.tts}
        onShow={props.onShow}
        onShorter={() => runInterpret("shorter")}
        onRegenerate={() => runInterpret("normal")}
        onUpdateIntent={updateReplyFromIntent}
        onCommit={props.onCommitDraft}
        isBusy={isInterpreting}
      />
    </section>
  );
}

function formatDebugTime(value: number | null) {
  if (!value) return "-";
  return new Date(value).toLocaleTimeString();
}

function ListenSpeechDebugPanel(props: {
  speech: SpeechInputProvider;
  listenSessionKey: number;
  textareaDebug: ListenTextareaDebug;
  textareaValue: string;
  mobileSpeech?: MediaRecorderTranscriptionProvider;
}) {
  const debug = props.speech.debug;
  const rows: Array<[string, string]> = [
    ["app debug version", APP_DEBUG_VERSION],
    ["speech supported", String(props.speech.isSupported)],
    ["status", props.speech.status],
    ["listen session id", `${props.listenSessionKey} / ${debug.listenSessionId}`],
    ["recognition instance id", debug.recognitionInstanceId === null ? "-" : String(debug.recognitionInstanceId)],
    ["last start attempt", formatDebugTime(debug.lastStartAttemptAt)],
    ["last start result", debug.lastStartResult],
    ["last error", [debug.lastErrorName, debug.lastErrorMessage].filter(Boolean).join(": ") || "-"],
    ["last onstart", formatDebugTime(debug.lastOnStartAt)],
    ["last onresult", formatDebugTime(debug.lastOnResultAt)],
    ["last onend", formatDebugTime(debug.lastOnEndAt)],
    ["last transcript", debug.lastTranscript || "-"],
    ["permission state", debug.permissionState],
    ["recognition active", String(debug.recognitionActive)],
    ["last stale callback ignored", String(debug.lastCallbackIgnoredAsStale)],
  ];
  if (props.mobileSpeech) {
    const mobileDebug = props.mobileSpeech.debug;
    rows.push(
      ["mobile recorder fallback", "true"],
      ["recorder status", props.mobileSpeech.status],
      ["audio blob size", mobileDebug.audioBlobSize === null ? "-" : String(mobileDebug.audioBlobSize)],
      ["audio mime type", mobileDebug.audioMimeType || "-"],
      ["recording start", formatDebugTime(mobileDebug.recordingStartTime)],
      ["recording stop", formatDebugTime(mobileDebug.recordingStopTime)],
      ["upload started", formatDebugTime(mobileDebug.uploadStartedAt)],
      ["upload finished", formatDebugTime(mobileDebug.uploadFinishedAt)],
      ["transcription HTTP", mobileDebug.transcriptionHttpStatus === null ? "-" : String(mobileDebug.transcriptionHttpStatus)],
      ["transcription code", mobileDebug.transcriptionErrorCode || "-"],
      ["transcription message", mobileDebug.transcriptionErrorMessage || "-"],
      ["last mobile transcription text", props.textareaDebug.lastMobileTranscriptionText || "-"],
      ["current textarea value", props.textareaValue || "-"],
      ["text written to textarea", String(props.textareaDebug.transcriptionTextWasWrittenToTextarea)],
      ["textarea setter called", formatDebugTime(props.textareaDebug.textareaSetterCalledAt)],
      ["last textarea clear", formatDebugTime(props.textareaDebug.lastTextareaClearAt)]
    );
  }

  return (
    <div className="space-y-1 rounded-[14px] border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-[11px] leading-5 text-amber-950">
      <p className="font-semibold">speech debug</p>
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2">
          <span className="text-amber-800">{label}</span>
          <span className="break-words">{value}</span>
        </div>
      ))}
    </div>
  );
}
