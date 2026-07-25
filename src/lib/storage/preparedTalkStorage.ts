"use client";

import type {
  PreparedTalkCategory,
  PreparedTalkItem,
  PreparedTalkPlan,
} from "@/lib/types/preparedTalk";
import { DEFAULT_PREPARED_TALK_PLANS } from "@/lib/defaultPreparedTalkPlans";
import { resetPreparedTalkPlanProgress } from "@/lib/preparedTalkParser";

const STORAGE_KEY = "spanish-field-assistant.prepared-talks.v1";

function normalizeItem(raw: Partial<PreparedTalkItem>, index: number): PreparedTalkItem | null {
  const now = Date.now();
  const sourceText = String(raw.sourceText || "").trim();
  const spanishText = String(raw.spanishText || "").trim();
  const englishText = String(raw.englishText || "").trim();
  const title = String(raw.title || sourceText.split("\n")[0] || "未命名话术").trim();
  if (!sourceText && !spanishText) return null;
  return {
    id: raw.id || `prepared-item-${now}-${index}`,
    title,
    sourceText,
    spanishText,
    chineseText: raw.chineseText,
    englishText: englishText || undefined,
    status: raw.status === "done" || raw.status === "skipped" ? raw.status : "pending",
    generationStatus:
      raw.generationStatus === "generating" || raw.generationStatus === "error"
        ? raw.generationStatus
        : englishText && spanishText ? "ready" : "idle",
    generationError: raw.generationError,
    important: Boolean(raw.important),
    isExpanded: Boolean(raw.isExpanded),
    sortOrder: typeof raw.sortOrder === "number" ? raw.sortOrder : index,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

function normalizeCategory(raw: Partial<PreparedTalkCategory>, index: number): PreparedTalkCategory | null {
  const items = Array.isArray(raw.items)
    ? raw.items.map((item, itemIndex) => normalizeItem(item, itemIndex)).filter((item): item is PreparedTalkItem => Boolean(item))
    : [];
  return {
    id: raw.id || `prepared-category-${Date.now()}-${index}`,
    title: String(raw.title || "未分类").trim(),
    isCollapsed: Boolean(raw.isCollapsed),
    isLocked: Boolean(raw.isLocked),
    sortOrder: typeof raw.sortOrder === "number" ? raw.sortOrder : index,
    items,
  };
}

function normalizePlan(raw: Partial<PreparedTalkPlan>, index: number): PreparedTalkPlan | null {
  const categories = Array.isArray(raw.categories)
    ? raw.categories.map((category, categoryIndex) => normalizeCategory(category, categoryIndex)).filter((category): category is PreparedTalkCategory => Boolean(category))
    : [];
  if (!raw.scenarioId) return null;
  const now = Date.now();
  return {
    id: raw.id || `prepared-plan-${now}-${index}`,
    scenarioId: raw.scenarioId,
    title: String(raw.title || "沟通清单").trim(),
    displayLanguageOrder: raw.displayLanguageOrder === "english-first" ? "english-first" : "chinese-first",
    categories,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    archived: Boolean(raw.archived),
  };
}

export function loadPreparedTalkPlans(): PreparedTalkPlan[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREPARED_TALK_PLANS.map((plan, index) => normalizePlan(plan, index)).filter((plan): plan is PreparedTalkPlan => Boolean(plan));
    const parsed = JSON.parse(raw) as Partial<PreparedTalkPlan>[];
    if (!Array.isArray(parsed)) return [];
    const storedPlans = parsed
      .map((plan, index) => normalizePlan(plan, index))
      .filter((plan): plan is PreparedTalkPlan => Boolean(plan));
    const storedIds = new Set(storedPlans.map((plan) => plan.id));
    const storedScenarioIds = new Set(storedPlans.map((plan) => plan.scenarioId));
    const missingDefaults = DEFAULT_PREPARED_TALK_PLANS
      .filter((plan) => !storedIds.has(plan.id) && !storedScenarioIds.has(plan.scenarioId))
      .map((plan, index) => normalizePlan(plan, storedPlans.length + index))
      .filter((plan): plan is PreparedTalkPlan => Boolean(plan));
    return [...storedPlans, ...missingDefaults];
  } catch {
    return [];
  }
}

export function savePreparedTalkPlans(plans: PreparedTalkPlan[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(plans));
}

export function getPreparedTalkPlanByScenario(scenarioId: string) {
  return loadPreparedTalkPlans()
    .filter((plan) => plan.scenarioId === scenarioId && !plan.archived)
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

export function upsertPreparedTalkPlan(plan: PreparedTalkPlan) {
  const plans = loadPreparedTalkPlans();
  const nextPlan = { ...plan, updatedAt: Date.now() };
  const exists = plans.some((item) => item.id === plan.id);
  const next = exists ? plans.map((item) => item.id === plan.id ? nextPlan : item) : [nextPlan, ...plans];
  savePreparedTalkPlans(next);
  return nextPlan;
}

export function deletePreparedTalkPlan(planId: string) {
  savePreparedTalkPlans(loadPreparedTalkPlans().filter((plan) => plan.id !== planId));
}

export function resetPreparedTalkProgress(planId: string) {
  const plans = loadPreparedTalkPlans();
  const next = plans.map((plan) => plan.id === planId ? resetPreparedTalkPlanProgress(plan) : plan);
  savePreparedTalkPlans(next);
  return next.find((plan) => plan.id === planId);
}

export const preparedTalkStorageKey = STORAGE_KEY;
