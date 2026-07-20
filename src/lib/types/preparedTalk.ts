export type PreparedTalkItemStatus = "pending" | "done" | "skipped";

export type PreparedTalkItemGenerationStatus = "idle" | "generating" | "ready" | "error";

export type PreparedTalkItem = {
  id: string;
  title: string;
  sourceText: string;
  spanishText: string;
  chineseText?: string;
  englishText?: string;
  status: PreparedTalkItemStatus;
  generationStatus: PreparedTalkItemGenerationStatus;
  generationError?: string;
  important?: boolean;
  isExpanded?: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
};

export type PreparedTalkCategory = {
  id: string;
  title: string;
  isCollapsed: boolean;
  isLocked: boolean;
  sortOrder: number;
  items: PreparedTalkItem[];
};

export type PreparedTalkPlan = {
  id: string;
  scenarioId: string;
  title: string;
  displayLanguageOrder?: "chinese-first" | "english-first";
  categories: PreparedTalkCategory[];
  createdAt: number;
  updatedAt: number;
  archived?: boolean;
};

export type PreparedTalkImportStats = {
  categoryCount: number;
  itemCount: number;
  readyCount: number;
  pendingGenerationCount: number;
};

export type PreparedTalkProgress = {
  total: number;
  done: number;
  skipped: number;
  pending: number;
};
