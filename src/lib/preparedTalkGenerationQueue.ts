import type { GenerateSpanishResult } from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";
import type { PreparedTalkItem, PreparedTalkPlan } from "@/lib/types/preparedTalk";

export type PreparedTalkGenerationTarget = "missing" | "failed";

export type PreparedTalkGenerationSummary = {
  attempted: number;
  successCount: number;
  failureCount: number;
};

export type PreparedTalkGenerator = (params: {
  sourceText: string;
  scenarioId: string;
  scenario?: Scenario;
}) => Promise<GenerateSpanishResult>;

export function shouldGeneratePreparedTalkItem(item: PreparedTalkItem, target: PreparedTalkGenerationTarget) {
  if (!item.sourceText.trim()) return false;
  if (target === "failed") return item.generationStatus === "error";
  return !item.spanishText.trim() || !item.englishText?.trim();
}

function updateItem(plan: PreparedTalkPlan, itemId: string, updater: (item: PreparedTalkItem) => PreparedTalkItem, now = Date.now()) {
  return {
    ...plan,
    categories: plan.categories.map((category) => ({
      ...category,
      items: category.items.map((item) => item.id === itemId ? updater(item) : item),
    })),
    updatedAt: now,
  };
}

export async function generatePreparedTalkItems(params: {
  plan: PreparedTalkPlan;
  scenario?: Scenario;
  target?: PreparedTalkGenerationTarget;
  maxConcurrency?: number;
  generator: PreparedTalkGenerator;
  onPlanChange?: (plan: PreparedTalkPlan) => void;
  onProgress?: (progress: { completed: number; total: number }) => void;
}): Promise<{ plan: PreparedTalkPlan; summary: PreparedTalkGenerationSummary; maxObservedConcurrency: number }> {
  const target = params.target || "missing";
  const maxConcurrency = Math.max(1, params.maxConcurrency || 2);
  const items = params.plan.categories
    .flatMap((category) => category.items)
    .filter((item) => shouldGeneratePreparedTalkItem(item, target));
  let nextPlan = params.plan;
  let activeCount = 0;
  let maxObservedConcurrency = 0;
  let cursor = 0;
  let completed = 0;
  let successCount = 0;
  let failureCount = 0;

  function publish(plan: PreparedTalkPlan) {
    nextPlan = plan;
    params.onPlanChange?.(nextPlan);
  }

  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor];
      cursor += 1;
      activeCount += 1;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, activeCount);
      publish(updateItem(nextPlan, item.id, (current) => ({ ...current, generationStatus: "generating", generationError: undefined })));
      try {
        const generated = await params.generator({
          sourceText: item.sourceText,
          scenarioId: params.plan.scenarioId,
          scenario: params.scenario,
        });
        successCount += 1;
        publish(updateItem(nextPlan, item.id, (current) => ({
          ...current,
          spanishText: current.spanishText.trim() || generated.spanish,
          chineseText: generated.chineseBackTranslation,
          englishText: current.englishText?.trim() || generated.englishTranslation,
          generationStatus: "ready",
          generationError: undefined,
          updatedAt: Date.now(),
        })));
      } catch (error) {
        failureCount += 1;
        publish(updateItem(nextPlan, item.id, (current) => ({
          ...current,
          generationStatus: "error",
          generationError: error instanceof Error ? error.message : "生成失败，请重试。",
          updatedAt: Date.now(),
        })));
      } finally {
        activeCount -= 1;
        completed += 1;
        params.onProgress?.({ completed, total: items.length });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(maxConcurrency, items.length) }, () => worker()));

  return {
    plan: nextPlan,
    summary: {
      attempted: items.length,
      successCount,
      failureCount,
    },
    maxObservedConcurrency,
  };
}
