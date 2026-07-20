"use client";

import type {
  ConversationMessage,
  ConversationSession,
  ConversationTurn,
  CurrentDraftReply,
} from "@/lib/types/conversation";

const STORAGE_KEY = "spanish-field-assistant.session.v1";

type ConversationStore = {
  storageVersion: 3;
  sessionsByScenario: Record<string, ConversationSession>;
  legacyMessages?: ConversationMessage[];
};

function createMessageId(prefix: string, createdAt: number, seed: string) {
  return `${prefix}-${createdAt}-${seed}`;
}

function getTurnReply(turn: ConversationTurn) {
  return {
    spanish: turn.finalReply?.spanish || turn.spanishText || "",
    chinese: turn.finalReply?.chinese || turn.chineseText || "",
    english: turn.finalReply?.english || turn.englishText || "",
  };
}

function migrateTurnsToMessages(turns: ConversationTurn[], fallbackScenarioId: string): ConversationMessage[] {
  const messages: ConversationMessage[] = [];
  const seen = new Set<string>();

  function pushMessage(message: ConversationMessage) {
    const key = [
      message.speaker,
      message.createdAt,
      message.spanishText,
      message.chineseText || "",
      message.englishText || "",
    ].join("|");
    if (seen.has(key) || !message.spanishText.trim()) return;
    seen.add(key);
    messages.push(message);
  }

  for (const turn of turns) {
    const createdAt = turn.createdAt || Date.now();
    const scenarioId = turn.scenarioId || fallbackScenarioId;

    if (turn.mode === "listen") {
      const otherSpanish = turn.otherSpanishText || turn.rawTranscript || "";
      pushMessage({
        id: createMessageId("migrated-other", createdAt, turn.id || "turn"),
        scenarioId,
        speaker: "other",
        spanishText: otherSpanish,
        chineseText: turn.otherChineseText,
        englishText: turn.otherEnglishText,
        intentSummary: turn.intentSummary,
        createdAt,
        source: "speech",
      });

      const reply = getTurnReply(turn);
      if (reply.spanish) {
        pushMessage({
          id: createMessageId("migrated-me", createdAt + 1, turn.id || "turn"),
          scenarioId,
          speaker: "me",
          spanishText: reply.spanish,
          chineseText: reply.chinese,
          englishText: reply.english,
          createdAt: createdAt + 1,
          source: "confirmed",
        });
      }
    } else if (turn.mode === "speak") {
      const reply = getTurnReply(turn);
      if (reply.spanish) {
        pushMessage({
          id: createMessageId("migrated-me", createdAt, turn.id || "turn"),
          scenarioId,
          speaker: "me",
          spanishText: reply.spanish,
          chineseText: reply.chinese,
          englishText: reply.english,
          sourceText: (turn.editedSourceText || turn.rawTranscript || "").trim() || undefined,
          createdAt,
          source: "confirmed",
        });
      }
    }
  }

  return messages.sort((a, b) => a.createdAt - b.createdAt);
}

function normalizeDraft(raw: unknown): CurrentDraftReply | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const draft = raw as Partial<CurrentDraftReply>;
  if (!draft.spanish) return undefined;
  return {
    id: draft.id || `draft-${Date.now()}`,
    spanish: draft.spanish,
    chinese: draft.chinese || "",
    english: draft.english || "",
    sourceText: draft.sourceText,
    importantDetails: Array.isArray(draft.importantDetails) ? draft.importantDetails : undefined,
    updatedAt: draft.updatedAt || Date.now(),
    acceptedMessageId: draft.acceptedMessageId,
    committedAt: draft.committedAt,
  };
}

export function createEmptySession(scenarioId: string): ConversationSession {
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
    updatedAt: Date.now(),
  };
}

function normalizeSession(raw: Partial<ConversationSession> | undefined, scenarioId: string): ConversationSession {
  const base = createEmptySession(scenarioId);
  if (!raw) return base;
  const messages = Array.isArray(raw.messages) ? raw.messages : [];
  const turns = Array.isArray(raw.turns) ? raw.turns : [];
  return {
    ...base,
    ...raw,
    storageVersion: 2,
    scenarioId,
    activeMode: raw.activeMode === "speak" || raw.activeMode === "listen" ? raw.activeMode : "listen",
    messages: messages
      .filter((message) => message?.spanishText?.trim())
      .map((message) => ({ ...message, scenarioId: message.scenarioId || scenarioId }))
      .filter((message) => message.scenarioId === scenarioId),
    currentDraftReply: normalizeDraft(raw.currentDraftReply),
    turns: turns.filter((turn) => !turn.scenarioId || turn.scenarioId === scenarioId),
    speakDraft: raw.speakDraft || "",
    listenDraft: raw.listenDraft || "",
    latestSpanish: raw.latestSpanish || "",
    updatedAt: raw.updatedAt || Date.now(),
  };
}

function migrateLegacySession(parsed: Partial<ConversationSession> & { turns?: ConversationTurn[]; messages?: ConversationMessage[] }, fallbackScenarioId: string): ConversationStore {
  const sessionsByScenario: Record<string, ConversationSession> = {};
  const legacyMessages: ConversationMessage[] = [];
  const fallback = parsed.scenarioId || fallbackScenarioId;
  const turns = Array.isArray(parsed.turns) ? parsed.turns : [];
  const rawMessages =
    parsed.storageVersion === 2 && Array.isArray(parsed.messages)
      ? parsed.messages
      : migrateTurnsToMessages(turns, fallback);
  const grouped = new Map<string, ConversationMessage[]>();

  for (const message of rawMessages) {
    if (!message?.spanishText?.trim()) continue;
    if (!message.scenarioId) {
      legacyMessages.push(message);
      continue;
    }
    const current = grouped.get(message.scenarioId) || [];
    current.push(message);
    grouped.set(message.scenarioId, current);
  }

  for (const [scenarioId, messages] of grouped) {
    sessionsByScenario[scenarioId] = normalizeSession(
      {
        ...parsed,
        scenarioId,
        messages,
        currentDraftReply: scenarioId === fallback ? parsed.currentDraftReply : undefined,
        speakDraft: scenarioId === fallback ? parsed.speakDraft : "",
        listenDraft: scenarioId === fallback ? parsed.listenDraft : "",
      },
      scenarioId
    );
  }

  if (!sessionsByScenario[fallback]) {
    sessionsByScenario[fallback] = normalizeSession({ ...parsed, messages: [] }, fallback);
  }

  return { storageVersion: 3, sessionsByScenario, legacyMessages };
}

function loadConversationStore(fallbackScenarioId: string): ConversationStore {
  if (typeof window === "undefined") {
    return { storageVersion: 3, sessionsByScenario: { [fallbackScenarioId]: createEmptySession(fallbackScenarioId) } };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { storageVersion: 3, sessionsByScenario: { [fallbackScenarioId]: createEmptySession(fallbackScenarioId) } };
    }

    const parsed = JSON.parse(raw) as Partial<ConversationStore> & Partial<ConversationSession> & {
      storageVersion?: number;
      turns?: ConversationTurn[];
      messages?: ConversationMessage[];
    };

    if (parsed.storageVersion === 3 && parsed.sessionsByScenario && typeof parsed.sessionsByScenario === "object") {
      const sessionsByScenario: Record<string, ConversationSession> = {};
      for (const [scenarioId, session] of Object.entries(parsed.sessionsByScenario)) {
        sessionsByScenario[scenarioId] = normalizeSession(session, scenarioId);
      }
      if (!sessionsByScenario[fallbackScenarioId]) {
        sessionsByScenario[fallbackScenarioId] = createEmptySession(fallbackScenarioId);
      }
      return { storageVersion: 3, sessionsByScenario, legacyMessages: parsed.legacyMessages || [] };
    }

    return migrateLegacySession(parsed, fallbackScenarioId);
  } catch {
    return { storageVersion: 3, sessionsByScenario: { [fallbackScenarioId]: createEmptySession(fallbackScenarioId) } };
  }
}

export function loadConversationSession(fallbackScenarioId: string): ConversationSession {
  const store = loadConversationStore(fallbackScenarioId);
  return store.sessionsByScenario[fallbackScenarioId] || createEmptySession(fallbackScenarioId);
}

export function loadAllConversationSessions(fallbackScenarioId = "free-talk"): ConversationSession[] {
  const store = loadConversationStore(fallbackScenarioId);
  return Object.values(store.sessionsByScenario);
}

export function saveConversationSession(session: ConversationSession) {
  if (typeof window === "undefined") return;
  const store = loadConversationStore(session.scenarioId);
  const normalized = normalizeSession(session, session.scenarioId);
  const next: ConversationStore = {
    ...store,
    storageVersion: 3,
    sessionsByScenario: {
      ...store.sessionsByScenario,
      [session.scenarioId]: { ...normalized, updatedAt: Date.now() },
    },
  };
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(next)
  );
}
