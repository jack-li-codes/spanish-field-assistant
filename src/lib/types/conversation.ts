export type LanguageCode = "zh-CN" | "en-US" | "es-MX";

export type ConversationMode = "listen" | "speak";

export type DetailType = "amount" | "date" | "phone" | "name" | "other";

export type ImportantDetail = {
  type: DetailType;
  value: string;
};

export type ConversationMessageSource =
  | "speech"
  | "manual"
  | "ai-suggestion"
  | "played"
  | "shown"
  | "confirmed";

export type ConversationMessage = {
  id: string;
  scenarioId: string;
  speaker: "other" | "me";
  spanishText: string;
  chineseText?: string;
  englishText?: string;
  sourceText?: string;
  intentSummary?: string;
  createdAt: number;
  source: ConversationMessageSource;
};

export type CurrentDraftReply = {
  id: string;
  spanish: string;
  chinese: string;
  english: string;
  sourceText?: string;
  importantDetails?: ImportantDetail[];
  updatedAt: number;
  acceptedMessageId?: string;
  committedAt?: number;
};

export type ConversationTurn = {
  id: string;
  mode: ConversationMode;
  scenarioId?: string;
  sourceLanguage: LanguageCode;
  rawTranscript: string;
  editedSourceText?: string;
  otherSpanishText?: string;
  otherChineseText?: string;
  otherEnglishText?: string;
  spanishText?: string;
  chineseText?: string;
  englishText?: string;
  finalReply?: {
    spanish: string;
    chinese: string;
    english: string;
  };
  draftSuggestedReply?: {
    spanish: string;
    chinese: string;
    english: string;
  };
  intentSummary?: string;
  importantDetails?: ImportantDetail[];
  createdAt: number;
};

export type GenerateSpanishResult = {
  spanish: string;
  chineseBackTranslation: string;
  englishTranslation: string;
  importantDetails: ImportantDetail[];
};

export type InterpretSpanishResult = {
  spanishOriginal: string;
  chineseMeaning: string;
  englishTranslation: string;
  intentSummary: string;
  suggestedReply: {
    spanish: string;
    chinese: string;
    english: string;
  };
  importantDetails: ImportantDetail[];
};

export type SpeechStatus =
  | "idle"
  | "requesting-permission"
  | "listening"
  | "processing"
  | "recovering"
  | "ready"
  | "error";

export type ConversationSession = {
  storageVersion: 2;
  scenarioId: string;
  activeMode: ConversationMode;
  messages: ConversationMessage[];
  currentDraftReply?: CurrentDraftReply;
  turns: ConversationTurn[];
  speakDraft: string;
  listenDraft: string;
  latestSpanish: string;
  updatedAt: number;
};
