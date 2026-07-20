"use client";

import { useEffect, useState } from "react";
import { Headphones, MessageCircle, Mic2 } from "lucide-react";
import type {
  ConversationMessage,
  ConversationMessageSource,
  ConversationSession,
  ConversationTurn,
  CurrentDraftReply,
} from "@/lib/types/conversation";
import { getScenarioById } from "@/lib/scenarios";
import { useScenarioLibrary } from "@/lib/storage/scenarioLibrary";
import { useElevenLabsTts } from "@/lib/tts/elevenLabsProvider";
import {
  loadConversationSession,
  saveConversationSession,
} from "@/lib/storage/conversationStorage";
import { saveCurrentScenarioId } from "@/lib/storage/scenarioStorage";
import {
  canCommitDraftReply,
  createDisplayOverlayState,
  type DraftCommitAction,
  getModeAfterDisplayClose,
  getModeAfterDraftCommit,
  getMessageSourceForDraftCommit,
  type DisplayOverlayState,
} from "@/lib/conversation/displayModeLifecycle";
import { getInitialConversationMode, type ConversationWorkMode } from "@/lib/conversation/modeLifecycle";
import { AppHeader } from "@/components/layout/AppHeader";
import { SpeakPanel } from "@/components/conversation/SpeakPanel";
import { ListenPanel } from "@/components/conversation/ListenPanel";
import { ConversationHistory } from "@/components/conversation/ConversationHistory";
import { ShowToOtherModal } from "@/components/conversation/ShowToOtherModal";
import { PreparedTalkPanel } from "@/components/prepared-talk/PreparedTalkPanel";

type WorkAction = ConversationWorkMode;

function getEditableHistoryText(message: ConversationMessage) {
  return message.sourceText?.trim() || message.chineseText?.trim() || "";
}

function createStableSession(scenarioId: string): ConversationSession {
  return {
    storageVersion: 2,
    scenarioId,
    activeMode: "listen",
    messages: [],
    currentDraftReply: undefined,
    turns: [],
    speakDraft: "",
    listenDraft: "",
    latestSpanish: "",
    updatedAt: 0,
  };
}

function ConversationSkeleton() {
  return (
    <div className="min-h-dvh bg-[#fbfaf7] text-stone-950">
      <AppHeader title="西班牙语现场助手" subtitle="正在载入" backHref="/" />
      <main className="mx-auto max-w-4xl space-y-4 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4">
        <div className="h-[74px] rounded-[18px] bg-white shadow-[0_1px_0_rgba(28,25,23,0.08)]" />
        <section className="rounded-[24px] bg-white p-5 shadow-[0_1px_0_rgba(28,25,23,0.08),0_16px_34px_rgba(28,25,23,0.07)]">
          <div className="h-4 w-20 rounded-full bg-stone-200" />
          <div className="mt-3 h-8 w-36 rounded-full bg-stone-200" />
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="h-24 rounded-[18px] bg-blue-50" />
            <div className="h-24 rounded-[18px] bg-emerald-50" />
          </div>
        </section>
      </main>
    </div>
  );
}

export function ConversationClient({
  scenarioId,
  initialMode,
  debugSpeech = false,
}: {
  scenarioId: string;
  initialMode?: WorkAction;
  debugSpeech?: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  if (!mounted) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        "[hydrate] ConversationClient render " +
          JSON.stringify({ mounted: false, loaded: false, firstSpeaker: null, activeAction: null, messageCount: 0 })
      );
    }
    return <ConversationSkeleton />;
  }

  return <MountedConversationClient scenarioId={scenarioId} initialMode={initialMode} debugSpeech={debugSpeech} />;
}

function MountedConversationClient({
  scenarioId,
  initialMode,
  debugSpeech,
}: {
  scenarioId: string;
  initialMode?: WorkAction;
  debugSpeech: boolean;
}) {
  const { activeScenarios, hasHydrated: scenariosLoaded, markUsed } = useScenarioLibrary();

  if (!scenariosLoaded) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        "[hydrate] ConversationClient render " +
          JSON.stringify({ mounted: true, loaded: false, firstSpeaker: null, activeAction: null, messageCount: 0 })
      );
    }
    return <ConversationSkeleton />;
  }

  return (
    <LoadedConversationClient
      key={scenarioId}
      scenarioId={scenarioId}
      initialMode={initialMode}
      debugSpeech={debugSpeech}
      activeScenarios={activeScenarios}
      markUsed={markUsed}
    />
  );
}

function LoadedConversationClient({
  scenarioId,
  initialMode,
  debugSpeech,
  activeScenarios,
  markUsed,
}: {
  scenarioId: string;
  initialMode?: WorkAction;
  debugSpeech: boolean;
  activeScenarios: ReturnType<typeof useScenarioLibrary>["activeScenarios"];
  markUsed: ReturnType<typeof useScenarioLibrary>["markUsed"];
}) {
  const scenario = activeScenarios.find((item) => item.id === scenarioId) || getScenarioById(scenarioId);
  const [session, setSession] = useState<ConversationSession>(() => createStableSession(scenarioId));
  const [activeAction, setActiveAction] = useState<WorkAction | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showToOther, setShowToOther] = useState<DisplayOverlayState | null>(null);
  const [reuseRequest, setReuseRequest] = useState<{ id: number; text: string } | null>(null);
  const [pendingReuseText, setPendingReuseText] = useState<string | null>(null);
  const [reuseConfirmText, setReuseConfirmText] = useState("");
  const tts = useElevenLabsTts();

  useEffect(() => {
    const saved = loadConversationSession(scenario.id);
    const nextSession = saved.scenarioId === scenario.id ? saved : { ...saved, scenarioId: scenario.id };
    const hasStarted = nextSession.messages.length > 0 || Boolean(nextSession.currentDraftReply);
    const nextActiveAction = getInitialConversationMode({
      initialMode,
      savedMode: nextSession.activeMode,
      hasStarted,
    });
    /* eslint-disable react-hooks/set-state-in-effect */
    setSession(initialMode ? { ...nextSession, activeMode: initialMode } : nextSession);
    setActiveAction(nextActiveAction);
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initialMode, scenario.id]);

  useEffect(() => {
    if (!loaded) return;
    saveCurrentScenarioId(scenario.id);
    markUsed(scenario.id);
    // markUsed is intentionally called once per loaded scenario id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, scenario.id]);

  useEffect(() => {
    if (!loaded) return;
    saveConversationSession(session);
  }, [loaded, session]);

  function updateSession(next: Partial<ConversationSession>) {
    setSession((current) => ({ ...current, ...next, updatedAt: Date.now() }));
  }

  function addMessage(message: ConversationMessage) {
    setSession((current) => ({
      ...current,
      messages: [...current.messages, message].slice(-120),
      updatedAt: Date.now(),
    }));
  }

  function updateDraftReply(reply: Omit<CurrentDraftReply, "id" | "updatedAt"> & { id?: string }) {
    setSession((current) => ({
      ...current,
      currentDraftReply: {
        id: reply.id || `draft-${Date.now()}`,
        spanish: reply.spanish,
        chinese: reply.chinese,
        english: reply.english,
        sourceText: reply.sourceText,
        importantDetails: reply.importantDetails,
        updatedAt: Date.now(),
      },
      latestSpanish: reply.spanish,
      updatedAt: Date.now(),
    }));
  }

  function commitDraftReply(source: Extract<ConversationMessageSource, "played" | "shown" | "confirmed">) {
    setSession((current) => {
      const draft = current.currentDraftReply;
      if (!draft?.spanish) return current;
      if (!canCommitDraftReply(draft)) {
        return {
          ...current,
          updatedAt: Date.now(),
        };
      }

      const createdAt = Date.now();
      const messageId = `me-${createdAt}-${draft.id}`;
      const message: ConversationMessage = {
        id: messageId,
        scenarioId: current.scenarioId,
        speaker: "me",
        spanishText: draft.spanish,
        chineseText: draft.chinese,
        englishText: draft.english,
        sourceText: draft.sourceText?.trim() || undefined,
        createdAt,
        source,
      };

      return {
        ...current,
        messages: [...current.messages, message].slice(-120),
        currentDraftReply: {
          ...draft,
          acceptedMessageId: messageId,
          committedAt: createdAt,
        },
        updatedAt: createdAt,
      };
    });
  }

  function updateTurn(turnId: string, next: Partial<ConversationTurn>) {
    setSession((current) => ({
      ...current,
      turns: current.turns.map((turn) =>
        turn.id === turnId ? { ...turn, ...next } : turn
      ),
      updatedAt: Date.now(),
    }));
  }

  function chooseAction(next: WorkAction) {
    tts.stop();
    setActiveAction(next);
    updateSession({ activeMode: next });
  }

  function handleCommitDraft(action: DraftCommitAction) {
    commitDraftReply(getMessageSourceForDraftCommit(action));
    const nextMode = getModeAfterDraftCommit(activeAction, action);
    if (nextMode !== activeAction) {
      setActiveAction(nextMode);
      if (nextMode) updateSession({ activeMode: nextMode });
    }
  }

  function handleShowToOther(text: string) {
    setShowToOther(createDisplayOverlayState(text, activeAction));
  }

  function handleShowHistoryMessage(message: ConversationMessage) {
    if (message.speaker !== "me" || !message.spanishText.trim()) return;
    tts.stop();
    setShowToOther(createDisplayOverlayState(message.spanishText, activeAction));
  }

  function handleCloseShowToOther() {
    const returnMode = getModeAfterDisplayClose(showToOther, activeAction);
    setShowToOther(null);
    if (returnMode && returnMode !== activeAction) {
      setActiveAction(returnMode);
      updateSession({ activeMode: returnMode });
    }
  }

  function deleteMessages(ids: string[]) {
    const idSet = new Set(ids);
    setSession((current) => ({
      ...current,
      messages: current.messages.filter((message) => !idSet.has(message.id)),
      updatedAt: Date.now(),
    }));
  }

  function clearMessages() {
    setSession((current) => ({
      ...current,
      messages: current.messages.filter((message) => message.scenarioId !== scenario.id),
      updatedAt: Date.now(),
    }));
  }

  function clearDrafts() {
    tts.clear();
    updateSession({
      speakDraft: "",
      listenDraft: "",
      currentDraftReply: undefined,
      latestSpanish: "",
    });
  }

  function loadTextIntoSpeakPanel(text: string) {
    loadHistoryTextForReuse(text);
  }

  function loadHistoryTextForReuse(text: string) {
    tts.stop();
    setActiveAction("speak");
    setSession((current) => ({
      ...current,
      activeMode: "speak",
      speakDraft: text,
      currentDraftReply: undefined,
      latestSpanish: "",
      updatedAt: Date.now(),
    }));
    setReuseRequest({ id: Date.now(), text });
    setPendingReuseText(null);
    setReuseConfirmText("");
  }

  function requestReuseText(text: string) {
    if (!text) return;

    if (session.currentDraftReply) {
      setPendingReuseText(text);
      setReuseConfirmText("当前有尚未使用的生成结果。载入历史话术将清除当前结果。");
      return;
    }

    if (session.speakDraft.trim()) {
      setPendingReuseText(text);
      setReuseConfirmText("当前有尚未完成的内容，是否用历史话术替换？");
      return;
    }

    loadTextIntoSpeakPanel(text);
  }

  function handleReuseHistoryMessage(message: ConversationMessage) {
    if (message.speaker !== "me") return;
    const text = getEditableHistoryText(message);
    if (!text) return;

    if (session.currentDraftReply) {
      setPendingReuseText(text);
      setReuseConfirmText("当前有尚未使用的生成结果。载入历史话术将清除当前结果。");
      return;
    }

    if (session.speakDraft.trim()) {
      setPendingReuseText(text);
      setReuseConfirmText("当前有尚未完成的内容，是否用历史话术替换？");
      return;
    }

    loadHistoryTextForReuse(text);
  }

  function handleShowPreparedTalkText(text: string) {
    if (!text.trim()) return;
    tts.stop();
    setShowToOther(createDisplayOverlayState(text, activeAction));
  }

  if (!loaded) {
    if (process.env.NODE_ENV === "development") {
      console.log(
        "[hydrate] ConversationClient render " +
          JSON.stringify({ mounted: true, loaded: false, firstSpeaker: null, activeAction: null, messageCount: 0 })
      );
    }
    return <ConversationSkeleton />;
  }

  if (process.env.NODE_ENV === "development") {
    console.log(
      "[hydrate] ConversationClient render " +
        JSON.stringify({ mounted: true, loaded, firstSpeaker: activeAction, activeAction, messageCount: session.messages.length })
    );
  }

  return (
    <div className="min-h-dvh bg-[#fbfaf7] text-stone-950">
      <AppHeader backHref="/" />
      <main className="mx-auto max-w-3xl space-y-4 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4">
        {!activeAction ? (
          <section className="rounded-[24px] bg-white p-5 shadow-[0_1px_0_rgba(28,25,23,0.08),0_16px_34px_rgba(28,25,23,0.07)]">
            <p className="text-[13px] font-semibold text-stone-500">新对话</p>
            <h2 className="mt-1 text-[24px] font-semibold text-stone-950">谁先说？</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => chooseAction("listen")}
                className="flex min-h-24 items-center gap-3 rounded-[18px] border border-blue-100 bg-blue-50 px-4 text-left text-blue-950 transition hover:border-blue-200"
              >
                <Headphones size={24} />
                <span>
                  <span className="block text-[17px] font-semibold">对方先说</span>
                  <span className="mt-1 block text-[13px] text-blue-800">进入后手动开始听西班牙语</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => chooseAction("speak")}
                className="flex min-h-24 items-center gap-3 rounded-[18px] border border-emerald-100 bg-emerald-50 px-4 text-left text-emerald-950 transition hover:border-emerald-200"
              >
                <MessageCircle size={24} />
                <span>
                  <span className="block text-[17px] font-semibold">我先说</span>
                  <span className="mt-1 block text-[13px] text-emerald-800">先准备一句西语回答</span>
                </span>
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="sticky top-2 z-10 grid grid-cols-2 gap-2 rounded-full bg-white/90 p-1 shadow-[0_1px_0_rgba(28,25,23,0.08),0_12px_24px_rgba(28,25,23,0.08)] backdrop-blur">
              <button
                type="button"
                onClick={() => chooseAction("listen")}
                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-[14px] font-semibold transition ${
                  activeAction === "listen" ? "bg-blue-700 text-white" : "text-stone-700"
                }`}
              >
                <Headphones size={17} />
                听对方
              </button>
              <button
                type="button"
                onClick={() => chooseAction("speak")}
                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-[14px] font-semibold transition ${
                  activeAction === "speak" ? "bg-emerald-700 text-white" : "text-stone-700"
                }`}
              >
                <Mic2 size={17} />
                我来说
              </button>
            </div>

            <PreparedTalkPanel
              scenario={scenario}
              tts={tts}
              onShowText={handleShowPreparedTalkText}
              onReuseText={requestReuseText}
            />

            {activeAction === "listen" ? (
              <ListenPanel
                scenarioId={scenario.id}
                scenario={scenario}
                draft={session.listenDraft}
                recentTurns={session.turns.slice(-6)}
                onDraftChange={(listenDraft) => updateSession({ listenDraft })}
                onOtherMessage={addMessage}
                onDraftReply={updateDraftReply}
                onClearDraftReply={() => updateSession({ currentDraftReply: undefined, latestSpanish: "" })}
                onUpdateTurn={updateTurn}
                onShow={handleShowToOther}
                onCommitDraft={handleCommitDraft}
                tts={tts}
                debugSpeech={debugSpeech}
              />
            ) : (
              <SpeakPanel
                scenarioId={scenario.id}
                scenario={scenario}
                draft={session.speakDraft}
                onDraftChange={(speakDraft) => updateSession({ speakDraft })}
                draftReply={session.currentDraftReply}
                onDraftReply={updateDraftReply}
                onClearDraftReply={() => updateSession({ currentDraftReply: undefined, latestSpanish: "" })}
                onUpdateTurn={updateTurn}
                onShow={handleShowToOther}
                onCommitDraft={handleCommitDraft}
                tts={tts}
                reuseRequest={reuseRequest}
              />
            )}
          </>
        )}

        <div className="flex justify-end">
          <span className="text-[12px] font-medium text-stone-400">已自动保存</span>
        </div>

        <ConversationHistory
          messages={session.messages}
          scenario={scenario}
          scenarios={activeScenarios}
          onDeleteMessages={deleteMessages}
          onClearMessages={clearMessages}
          tts={tts}
          onShowMessage={handleShowHistoryMessage}
          onReuseMessage={handleReuseHistoryMessage}
        />
        {(session.speakDraft || session.listenDraft || session.currentDraftReply) ? (
          <div className="flex justify-end">
            <button type="button" onClick={clearDrafts} className="min-h-10 rounded-full bg-stone-100 px-3 text-[13px] font-medium text-stone-600">
              清除当前草稿
            </button>
          </div>
        ) : null}
      </main>

      <ShowToOtherModal text={showToOther?.text || null} onClose={handleCloseShowToOther} tts={tts} />
      {reuseConfirmText ? (
        <div className="fixed inset-0 z-50 flex items-end bg-stone-950/30 p-3 sm:items-center sm:justify-center">
          <section className="w-full max-w-sm rounded-[20px] bg-white p-4 shadow-2xl">
            <p className="text-[16px] font-semibold leading-6 text-stone-950">{reuseConfirmText}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingReuseText(null);
                  setReuseConfirmText("");
                }}
                className="min-h-11 flex-1 rounded-full border border-stone-300 text-[14px] font-semibold text-stone-800"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingReuseText) loadHistoryTextForReuse(pendingReuseText);
                }}
                className="min-h-11 flex-1 rounded-full bg-emerald-700 text-[14px] font-semibold text-white"
              >
                载入历史话术
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
