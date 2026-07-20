import type {
  PreparedTalkCategory,
  PreparedTalkImportStats,
  PreparedTalkItem,
  PreparedTalkItemStatus,
  PreparedTalkPlan,
  PreparedTalkProgress,
} from "@/lib/types/preparedTalk";

const CHINESE_CATEGORY_RE = /^[一二三四五六七八九十百]+、\s*(.+)$/;
const NUMBER_CATEGORY_RE = /^\d+、\s*(.+)$/;
const ITEM_TITLE_RE = /^\d+[.)]\s*(.+)$/;
const FIELD_RE = /^(Spanish|Español|中文|English)[:：]\s*(.*)$/i;

function createId(prefix: string, seed: string | number) {
  return `${prefix}-${seed}-${Math.random().toString(36).slice(2, 8)}`;
}

function cleanLines(text: string) {
  return text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim());
}

function getCategoryTitle(line: string) {
  return line.match(CHINESE_CATEGORY_RE)?.[1]?.trim() || line.match(NUMBER_CATEGORY_RE)?.[1]?.trim() || "";
}

function getItemTitle(line: string) {
  return line.match(ITEM_TITLE_RE)?.[1]?.trim() || "";
}

function getField(line: string) {
  const match = line.match(FIELD_RE);
  if (!match) return null;
  const key = match[1].toLowerCase();
  return {
    key: key === "español" ? "spanish" : key === "中文" ? "chinese" : key,
    value: match[2]?.trim() || "",
  };
}

function createItem(params: {
  title: string;
  bodyLines: string[];
  sortOrder: number;
  now: number;
}): PreparedTalkItem | null {
  const fields: Record<string, string[]> = {};
  const unlabeled: string[] = [];
  let activeField = "";

  for (const rawLine of params.bodyLines) {
    const line = rawLine.trim();
    if (!line) continue;
    const field = getField(line);
    if (field) {
      activeField = field.key;
      fields[activeField] = fields[activeField] || [];
      if (field.value) fields[activeField].push(field.value);
      continue;
    }
    if (activeField) {
      fields[activeField].push(line);
    } else {
      unlabeled.push(line);
    }
  }

  const sourceText = (fields.chinese?.join("\n") || unlabeled.join("\n")).trim();
  const spanishText = (fields.spanish?.join("\n") || "").trim();
  const englishText = (fields.english?.join("\n") || "").trim();
  if (!params.title.trim() && !sourceText && !spanishText) return null;

  return {
    id: createId("prepared-item", `${params.now}-${params.sortOrder}`),
    title: params.title.trim() || sourceText.split("\n")[0]?.slice(0, 32) || "未命名话术",
    sourceText,
    spanishText,
    chineseText: sourceText,
    englishText: englishText || undefined,
    status: "pending",
    generationStatus: englishText && spanishText ? "ready" : "idle",
    important: false,
    isExpanded: false,
    sortOrder: params.sortOrder,
    createdAt: params.now,
    updatedAt: params.now,
  };
}

export function getPreparedTalkImportStats(categories: PreparedTalkCategory[]): PreparedTalkImportStats {
  const items = categories.flatMap((category) => category.items);
  const readyCount = items.filter((item) => item.englishText?.trim() && item.spanishText.trim()).length;
  return {
    categoryCount: categories.length,
    itemCount: items.length,
    readyCount,
    pendingGenerationCount: items.length - readyCount,
  };
}

export function getPreparedTalkProgress(categories: PreparedTalkCategory[]): PreparedTalkProgress {
  const items = categories.flatMap((category) => category.items);
  const done = items.filter((item) => item.status === "done").length;
  const skipped = items.filter((item) => item.status === "skipped").length;
  return {
    total: items.length,
    done,
    skipped,
    pending: items.length - done - skipped,
  };
}

export function parsePreparedTalkText(params: {
  text: string;
  scenarioId: string;
  title?: string;
  now?: number;
}): PreparedTalkPlan {
  const now = params.now || Date.now();
  const lines = cleanLines(params.text);
  const categories: PreparedTalkCategory[] = [];
  let currentCategory: PreparedTalkCategory | null = null;
  let currentItemTitle = "";
  let currentItemLines: string[] = [];
  let itemOrder = 0;

  function ensureCategory(title = "未分类") {
    if (!currentCategory) {
      currentCategory = {
        id: createId("prepared-category", `${now}-${categories.length}`),
        title,
        isCollapsed: true,
        isLocked: false,
        sortOrder: categories.length,
        items: [],
      };
      categories.push(currentCategory);
    }
    return currentCategory;
  }

  function flushItem() {
    if (!currentItemTitle && !currentItemLines.some(Boolean)) return;
    const category = ensureCategory();
    const item = createItem({
      title: currentItemTitle,
      bodyLines: currentItemLines,
      sortOrder: itemOrder,
      now,
    });
    if (item) {
      category.items.push(item);
      itemOrder += 1;
    }
    currentItemTitle = "";
    currentItemLines = [];
  }

  for (const line of lines) {
    if (!line) continue;
    const categoryTitle = getCategoryTitle(line);
    if (categoryTitle && !getField(line)) {
      flushItem();
      currentCategory = {
        id: createId("prepared-category", `${now}-${categories.length}`),
        title: categoryTitle,
        isCollapsed: true,
        isLocked: false,
        sortOrder: categories.length,
        items: [],
      };
      categories.push(currentCategory);
      continue;
    }

    const itemTitle = getItemTitle(line);
    if (itemTitle) {
      flushItem();
      ensureCategory();
      currentItemTitle = itemTitle;
      continue;
    }

    currentItemLines.push(line);
  }

  flushItem();

  return {
    id: createId("prepared-plan", now),
    scenarioId: params.scenarioId,
    title: params.title?.trim() || "沟通清单",
    displayLanguageOrder: "chinese-first",
    categories: categories.filter((category) => category.items.length),
    createdAt: now,
    updatedAt: now,
  };
}

export function setPreparedTalkItemStatus(
  plan: PreparedTalkPlan,
  itemId: string,
  status: PreparedTalkItemStatus,
  now = Date.now()
): PreparedTalkPlan {
  return {
    ...plan,
    categories: plan.categories.map((category) => ({
      ...category,
      items: category.items.map((item) => item.id === itemId ? { ...item, status, updatedAt: now } : item),
    })),
    updatedAt: now,
  };
}

export function resetPreparedTalkPlanProgress(plan: PreparedTalkPlan, now = Date.now()): PreparedTalkPlan {
  return {
    ...plan,
    categories: plan.categories.map((category) => ({
      ...category,
      items: category.items.map((item) => ({ ...item, status: "pending", updatedAt: now })),
    })),
    updatedAt: now,
  };
}
