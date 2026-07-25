"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Edit3, Eye, Lock, Plus, RefreshCw, RotateCcw, Trash2, Unlock } from "lucide-react";
import { generateSpanish } from "@/lib/ai/generateSpanish";
import {
  generatePreparedTalkItems,
  type PreparedTalkGenerationTarget,
} from "@/lib/preparedTalkGenerationQueue";
import {
  getPreparedTalkImportStats,
  getPreparedTalkProgress,
  parsePreparedTalkText,
} from "@/lib/preparedTalkParser";
import {
  getPreparedTalkPlanByScenario,
  upsertPreparedTalkPlan,
} from "@/lib/storage/preparedTalkStorage";
import type {
  PreparedTalkCategory,
  PreparedTalkItem,
  PreparedTalkPlan,
} from "@/lib/types/preparedTalk";
import type { Scenario } from "@/lib/types/scenario";
import type { TtsProvider } from "@/lib/tts/types";
import { cn } from "@/lib/utils";
import { AudioPlayerButton } from "@/components/audio/AudioPlayerButton";

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyPlan(scenarioId: string): PreparedTalkPlan {
  const now = Date.now();
  return {
    id: createId("prepared-plan"),
    scenarioId,
    title: "沟通清单",
    displayLanguageOrder: "chinese-first",
    categories: [],
    createdAt: now,
    updatedAt: now,
  };
}

function createCategory(title: string, sortOrder: number): PreparedTalkCategory {
  return {
    id: createId("prepared-category"),
    title: title.trim() || "新类别",
    isCollapsed: true,
    isLocked: false,
    sortOrder,
    items: [],
  };
}

function createItem(title: string, sourceText: string, sortOrder: number): PreparedTalkItem {
  const now = Date.now();
  return {
    id: createId("prepared-item"),
    title: title.trim() || "新话术",
    sourceText: sourceText.trim(),
    spanishText: "",
    chineseText: sourceText.trim(),
    status: "pending",
    generationStatus: "idle",
    important: false,
    isExpanded: false,
    sortOrder,
    createdAt: now,
    updatedAt: now,
  };
}

function countErrors(plan: PreparedTalkPlan | null) {
  return plan?.categories.flatMap((category) => category.items).filter((item) => item.generationStatus === "error").length || 0;
}

function isPreparedTalkItemReady(item: PreparedTalkItem) {
  return Boolean(item.englishText?.trim() && item.spanishText.trim());
}

function mergePlan(current: PreparedTalkPlan | null, imported: PreparedTalkPlan) {
  if (!current) return imported;
  return {
    ...current,
    categories: [...current.categories, ...imported.categories.map((category, index) => ({
      ...category,
      sortOrder: current.categories.length + index,
    }))],
    updatedAt: Date.now(),
  };
}

function toChineseOrdinal(value: number) {
  const digits = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (value <= 0) return String(value);
  if (value < 10) return digits[value];
  if (value === 10) return "十";
  if (value < 20) return `十${digits[value - 10]}`;
  if (value < 100) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    return `${digits[tens]}十${ones ? digits[ones] : ""}`;
  }
  return String(value);
}

export function PreparedTalkPanel(props: {
  scenario: Scenario;
  tts: TtsProvider;
  onShowText: (text: string) => void;
  onReuseText: (text: string) => void;
}) {
  const [hasHydrated, setHasHydrated] = useState(false);
  const [plan, setPlan] = useState<PreparedTalkPlan | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isManagementOpen, setIsManagementOpen] = useState(false);
  const [isTalksOpen, setIsTalksOpen] = useState(false);
  const [isManualAddOpen, setIsManualAddOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [previewPlan, setPreviewPlan] = useState<PreparedTalkPlan | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ completed: number; total: number } | null>(null);
  const [batchNotice, setBatchNotice] = useState("");
  const [editing, setEditing] = useState<{ categoryId: string; itemId: string } | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSource, setDraftSource] = useState("");
  const [draftEnglish, setDraftEnglish] = useState("");
  const [draftSpanish, setDraftSpanish] = useState("");
  const [draftImportant, setDraftImportant] = useState(false);
  const [newCategoryTitle, setNewCategoryTitle] = useState("");
  const [newItemCategoryId, setNewItemCategoryId] = useState("");
  const [newItemTitle, setNewItemTitle] = useState("");
  const [newItemSource, setNewItemSource] = useState("");
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setPlan(getPreparedTalkPlanByScenario(props.scenario.id) || null);
    setHasHydrated(true);
  }, [props.scenario.id]);

  useEffect(() => {
    if (!hasHydrated || !plan) return;
    upsertPreparedTalkPlan(plan);
  }, [hasHydrated, plan]);

  const progress = useMemo(() => getPreparedTalkProgress(plan?.categories || []), [plan]);
  const statsText = `${plan?.categories.length || 0} 类 · ${progress.total} 项 · 已完成 ${progress.done}`;
  const previewStats = useMemo(() => previewPlan ? getPreparedTalkImportStats(previewPlan.categories) : null, [previewPlan]);
  const displayLanguageOrder = plan?.displayLanguageOrder || "chinese-first";
  const orderedCategories = useMemo(
    () => [...(plan?.categories || [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [plan]
  );
  const pendingGenerationCount = useMemo(
    () => plan?.categories.flatMap((category) => category.items).filter((item) => !isPreparedTalkItemReady(item)).length || 0,
    [plan]
  );

  function updatePlan(updater: (current: PreparedTalkPlan) => PreparedTalkPlan) {
    setPlan((current) => updater(current || createEmptyPlan(props.scenario.id)));
  }

  function updateCategory(categoryId: string, updater: (category: PreparedTalkCategory) => PreparedTalkCategory) {
    updatePlan((current) => ({
      ...current,
      categories: current.categories.map((category) => category.id === categoryId ? updater(category) : category),
      updatedAt: Date.now(),
    }));
  }

  function updateItem(categoryId: string, itemId: string, updater: (item: PreparedTalkItem) => PreparedTalkItem) {
    updateCategory(categoryId, (category) => ({
      ...category,
      items: category.items.map((item) => item.id === itemId ? updater(item) : item),
    }));
  }

  function previewImport(text = importText) {
    const next = parsePreparedTalkText({ text, scenarioId: props.scenario.id });
    setPreviewPlan(next);
  }

  async function importPreview(shouldGenerate: boolean) {
    if (!previewPlan) return;
    const merged = mergePlan(plan, previewPlan);
    setPlan(merged);
    setImportText("");
    setPreviewPlan(null);
    setIsOpen(true);
    setIsTalksOpen(true);
    setIsManagementOpen(true);
    window.requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    if (shouldGenerate) {
      await generatePlan(merged, "missing");
    }
  }

  async function generatePlan(targetPlan: PreparedTalkPlan, target: PreparedTalkGenerationTarget) {
    setBatchNotice("");
    setIsManagementOpen(true);
    setBatchProgress({ completed: 0, total: 0 });
    const result = await generatePreparedTalkItems({
      plan: targetPlan,
      scenario: props.scenario,
      target,
      maxConcurrency: 2,
      generator: generateSpanish,
      onPlanChange: setPlan,
      onProgress: setBatchProgress,
    });
    setPlan(result.plan);
    setBatchProgress(null);
    setBatchNotice(`生成完成：成功 ${result.summary.successCount}，失败 ${result.summary.failureCount}`);
  }

  async function regenerateItem(categoryId: string, item: PreparedTalkItem) {
    if (!item.sourceText.trim()) return;
    updateItem(categoryId, item.id, (current) => ({ ...current, generationStatus: "generating", generationError: undefined }));
    try {
      const next = await generateSpanish({ sourceText: item.sourceText, scenarioId: props.scenario.id, scenario: props.scenario });
      updateItem(categoryId, item.id, (current) => ({
        ...current,
        spanishText: next.spanish,
        chineseText: next.chineseBackTranslation,
        englishText: next.englishTranslation,
        generationStatus: "ready",
        generationError: undefined,
        updatedAt: Date.now(),
      }));
    } catch (error) {
      updateItem(categoryId, item.id, (current) => ({
        ...current,
        generationStatus: "error",
        generationError: error instanceof Error ? error.message : "生成失败，请重试。",
        updatedAt: Date.now(),
      }));
    }
  }

  function startEdit(categoryId: string, item: PreparedTalkItem) {
    setEditing({ categoryId, itemId: item.id });
    setDraftTitle(item.title);
    setDraftSource(item.sourceText);
    setDraftEnglish(item.englishText || "");
    setDraftSpanish(item.spanishText);
    setDraftImportant(Boolean(item.important));
  }

  function saveEdit() {
    if (!editing) return;
    updateItem(editing.categoryId, editing.itemId, (item) => ({
      ...item,
      title: draftTitle.trim() || item.title,
      sourceText: draftSource.trim(),
      englishText: draftEnglish.trim() || undefined,
      spanishText: draftSpanish.trim(),
      chineseText: draftSource.trim(),
      important: draftImportant,
      generationStatus: draftEnglish.trim() && draftSpanish.trim() ? "ready" : "idle",
      generationError: undefined,
      updatedAt: Date.now(),
    }));
    setEditing(null);
  }

  function addCategory() {
    const title = newCategoryTitle.trim();
    if (!title) return;
    updatePlan((current) => ({
      ...current,
      categories: [...current.categories, createCategory(title, current.categories.length)],
      updatedAt: Date.now(),
    }));
    setNewCategoryTitle("");
  }

  function addItem() {
    if (!newItemCategoryId || !newItemSource.trim()) return;
    updateCategory(newItemCategoryId, (category) => {
      if (category.isLocked) return category;
      return {
        ...category,
        items: [...category.items, createItem(newItemTitle, newItemSource, category.items.length)],
      };
    });
    setNewItemTitle("");
    setNewItemSource("");
  }

  function resetProgress() {
    updatePlan((current) => ({
      ...current,
      categories: current.categories.map((category) => ({
        ...category,
        items: category.items.map((item) => ({ ...item, status: "pending", updatedAt: Date.now() })),
      })),
      updatedAt: Date.now(),
    }));
  }

  if (!hasHydrated) return null;

  return (
    <section ref={panelRef} className="rounded-[16px] bg-white px-3 py-3 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
      <button
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        className="flex min-h-12 w-full items-center justify-between gap-3 text-left"
      >
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-stone-800">沟通清单</span>
          <span className="mt-0.5 block text-[12px] font-medium text-stone-500">
            {statsText}{batchProgress ? ` · 正在生成 ${batchProgress.completed} / ${batchProgress.total}` : ""}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-stone-100 px-3 py-2 text-[13px] font-semibold text-stone-700">
          {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          {isOpen ? "收起" : "展开"}
        </span>
      </button>

      {isOpen ? (
        <div className="mt-3 space-y-3">
          <section className="rounded-[14px] bg-stone-50 p-2">
            <button
              type="button"
              onClick={() => setIsManagementOpen((value) => !value)}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-[14px] font-semibold text-stone-800">
                {isManagementOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                准备与管理
              </span>
              <span className="shrink-0 text-[12px] font-medium text-stone-500">
                {batchNotice || (pendingGenerationCount ? `待生成 ${pendingGenerationCount}` : "已准备")}
              </span>
            </button>

            {isManagementOpen ? (
              <div className="mt-2 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={!plan} onClick={() => plan && generatePlan(plan, "missing")} className="min-h-10 rounded-full bg-stone-950 px-3 text-[13px] font-semibold text-white disabled:opacity-40">
                    生成全部西班牙语
                  </button>
                  <button type="button" disabled={!plan || !countErrors(plan)} onClick={() => plan && generatePlan(plan, "failed")} className="min-h-10 rounded-full bg-amber-50 px-3 text-[13px] font-semibold text-amber-800 disabled:opacity-40">
                    重试失败项
                  </button>
                  <button type="button" disabled={!plan} onClick={resetProgress} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40">
                    重置完成状态
                  </button>
                  <button type="button" disabled={!plan} onClick={() => updatePlan((current) => ({ ...current, categories: current.categories.map((category) => ({ ...category, isCollapsed: true })) }))} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40">
                    收起全部
                  </button>
                  <button type="button" disabled={!plan} onClick={() => updatePlan((current) => ({ ...current, categories: current.categories.map((category) => ({ ...category, isCollapsed: false })) }))} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40">
                    展开全部
                  </button>
                  <button type="button" disabled={!plan} onClick={() => updatePlan((current) => ({ ...current, categories: current.categories.map((category) => ({ ...category, isLocked: true })) }))} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40">
                    锁定全部
                  </button>
                  <button type="button" disabled={!plan} onClick={() => updatePlan((current) => ({ ...current, categories: current.categories.map((category) => ({ ...category, isLocked: false })) }))} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40">
                    解锁全部
                  </button>
                </div>

                {batchProgress ? (
                  <p className="rounded-[12px] bg-emerald-50 px-3 py-2 text-[13px] font-medium text-emerald-800">
                    正在生成 {batchProgress.completed} / {batchProgress.total}
                  </p>
                ) : null}
                {batchNotice ? <p className="text-[13px] font-medium text-stone-500">{batchNotice}</p> : null}

                <details className="rounded-[14px] bg-white p-3">
                  <summary className="cursor-pointer text-[13px] font-semibold text-stone-700">批量导入</summary>
                  <div className="mt-3 space-y-2">
                    <textarea
                      value={importText}
                      onChange={(event) => {
                        setImportText(event.target.value);
                        previewImport(event.target.value);
                      }}
                      rows={7}
                      placeholder="粘贴分类和话术，例如：一、到达后先报到..."
                      className="w-full resize-y rounded-[14px] border border-stone-200 bg-white px-3 py-2 text-[15px] leading-6 outline-none focus:border-stone-400"
                    />
                    {previewStats ? (
                      <p className="text-[13px] leading-5 text-stone-600">
                        识别到 {previewStats.categoryCount} 个类别、{previewStats.itemCount} 条话术。已有西班牙语 {previewStats.readyCount}，待生成 {previewStats.pendingGenerationCount}。
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => { setImportText(""); setPreviewPlan(null); }} className="min-h-10 rounded-full border border-stone-300 px-3 text-[13px] font-semibold text-stone-700">
                        取消
                      </button>
                      <button type="button" disabled={!previewPlan?.categories.length} onClick={() => importPreview(false)} className="min-h-10 rounded-full bg-stone-950 px-3 text-[13px] font-semibold text-white disabled:opacity-40">
                        导入
                      </button>
                      <button type="button" disabled={!previewPlan?.categories.length} onClick={() => importPreview(true)} className="min-h-10 rounded-full bg-emerald-700 px-3 text-[13px] font-semibold text-white disabled:opacity-40">
                        导入并生成
                      </button>
                    </div>
                  </div>
                </details>

                <section className="rounded-[14px] bg-white p-3">
                  <button
                    type="button"
                    onClick={() => setIsManualAddOpen((value) => !value)}
                    className="flex min-h-10 w-full items-center justify-between gap-3 text-left"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      {isManualAddOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      <span className="text-[13px] font-semibold text-stone-700">手工新增</span>
                    </span>
                    <span className="shrink-0 text-[12px] font-medium text-stone-500">新增分类或话术</span>
                  </button>
                  {isManualAddOpen ? (
                    <div className="mt-3 space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <input value={newCategoryTitle} onChange={(event) => setNewCategoryTitle(event.target.value)} placeholder="新类别名称" className="min-h-10 min-w-0 flex-1 rounded-full border border-stone-200 px-3 text-[14px] outline-none" />
                        <button type="button" onClick={addCategory} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-stone-100 px-3 text-[13px] font-semibold text-stone-700">
                          <Plus size={15} />
                          新增类别
                        </button>
                      </div>
                      {plan?.categories.length ? (
                        <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                          <select value={newItemCategoryId} onChange={(event) => setNewItemCategoryId(event.target.value)} className="min-h-10 rounded-full border border-stone-200 bg-white px-3 text-[14px]">
                            <option value="">选择类别</option>
                            {orderedCategories.map((category) => (
                              <option key={category.id} value={category.id} disabled={category.isLocked}>{category.title}{category.isLocked ? "（已锁定）" : ""}</option>
                            ))}
                          </select>
                          <input value={newItemTitle} onChange={(event) => setNewItemTitle(event.target.value)} placeholder="话术标题" className="min-h-10 rounded-full border border-stone-200 px-3 text-[14px] outline-none" />
                          <textarea value={newItemSource} onChange={(event) => setNewItemSource(event.target.value)} placeholder="中文内容" rows={2} className="min-h-14 rounded-[14px] border border-stone-200 px-3 py-2 text-[14px] outline-none sm:col-span-2" />
                          <button type="button" onClick={addItem} disabled={!newItemCategoryId || !newItemSource.trim()} className="min-h-10 rounded-full bg-stone-100 px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40 sm:col-span-2">
                            新增话术
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              </div>
            ) : null}
          </section>

          <section className="rounded-[14px] bg-stone-50 p-2">
            <button
              type="button"
              onClick={() => setIsTalksOpen((value) => !value)}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-[14px] font-semibold text-stone-800">
                {isTalksOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                已准备话术
              </span>
              <span className="shrink-0 text-[12px] font-medium text-stone-500">{statsText}</span>
            </button>

            {isTalksOpen ? (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2 rounded-[12px] bg-white px-3 py-2">
                  <span className="text-[13px] font-semibold text-stone-700">显示顺序：</span>
                  <div className="flex rounded-full bg-stone-100 p-1">
                    <button
                      type="button"
                      onClick={() => updatePlan((current) => ({ ...current, displayLanguageOrder: "chinese-first", updatedAt: Date.now() }))}
                      className={cn(
                        "min-h-9 rounded-full px-3 text-[13px] font-semibold",
                        displayLanguageOrder === "chinese-first" ? "bg-stone-950 text-white" : "text-stone-700"
                      )}
                    >
                      中文优先
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePlan((current) => ({ ...current, displayLanguageOrder: "english-first", updatedAt: Date.now() }))}
                      className={cn(
                        "min-h-9 rounded-full px-3 text-[13px] font-semibold",
                        displayLanguageOrder === "english-first" ? "bg-stone-950 text-white" : "text-stone-700"
                      )}
                    >
                      英文优先
                    </button>
                  </div>
                </div>
                {orderedCategories.map((category, categoryIndex) => {
              const categoryProgress = getPreparedTalkProgress([category]);
              return (
                <section key={category.id} className="rounded-[14px] border border-stone-100 bg-white p-2">
                  <div className="flex flex-wrap items-start justify-between gap-2 rounded-[13px] border border-stone-200 bg-stone-100 px-3 py-3 shadow-[0_1px_0_rgba(28,25,23,0.06)]">
                    <button type="button" onClick={() => updateCategory(category.id, (current) => ({ ...current, isCollapsed: !current.isCollapsed }))} className="inline-flex min-h-11 min-w-0 flex-1 items-start gap-2 text-left">
                      <span className="mt-0.5 shrink-0 text-stone-700">
                        {category.isCollapsed ? <ChevronRight size={19} /> : <ChevronDown size={19} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block whitespace-normal break-words text-[16px] font-bold leading-5 text-stone-950">{toChineseOrdinal(categoryIndex + 1)}、{category.title}</span>
                        <span className="mt-1 block text-[12px] font-medium text-stone-500">已完成 {categoryProgress.done} / {categoryProgress.total}</span>
                      </span>
                    </button>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={(event) => { event.stopPropagation(); updateCategory(category.id, (current) => ({ ...current, isLocked: !current.isLocked })); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-stone-100 px-3 text-[13px] font-semibold text-stone-700">
                        {category.isLocked ? <Lock size={14} /> : <Unlock size={14} />}
                        {category.isLocked ? "已锁定" : "锁定"}
                      </button>
                      {!category.isLocked ? (
                        <button type="button" onClick={(event) => { event.stopPropagation(); updatePlan((current) => ({ ...current, categories: current.categories.filter((item) => item.id !== category.id), updatedAt: Date.now() })); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-red-50 px-3 text-[13px] font-semibold text-red-700">
                          <Trash2 size={14} />
                          删除
                        </button>
                      ) : null}
                    </div>
                  </div>

                      {!category.isCollapsed ? (
                        <div className="ml-2 mt-3 space-y-2 border-l border-stone-200 pl-3">
                          {category.items.map((item) => {
                            const englishDisplay = item.englishText?.trim() || "尚未生成";
                            const chineseDisplay = item.sourceText?.trim() || item.chineseText?.trim() || "";
                            const spanishDisplay = item.spanishText.trim();
                            const languageBlocks =
                              displayLanguageOrder === "english-first"
                                ? [
                                    { label: "English", text: englishDisplay, tone: "text-stone-800" },
                                    { label: "中文", text: chineseDisplay, tone: "text-stone-700" },
                                  ]
                                : [
                                    { label: "中文", text: chineseDisplay, tone: "text-stone-700" },
                                    { label: "English", text: englishDisplay, tone: "text-stone-800" },
                                  ];
                            return (
                            <details key={item.id} open={item.isExpanded} className={cn("rounded-[12px] border border-stone-100 bg-stone-50 px-3 py-2", item.status === "done" && "opacity-60")}>
                              <summary className="cursor-pointer text-[14px] font-semibold text-stone-800">
                                {item.status === "done" ? "☑" : "☐"} {item.sortOrder + 1}. {item.title}
                              </summary>
                              <div className="mt-2 space-y-3">
                                {languageBlocks.map((block) => (
                                  <div key={block.label}>
                                    <p className="text-[13px] font-semibold text-stone-900">{block.label}：</p>
                                    <p className={cn("mt-1 whitespace-pre-wrap break-words text-[15px] leading-6", block.tone)}>{block.text || "尚未生成"}</p>
                                  </div>
                                ))}
                                <div>
                                  <p className="text-[13px] font-semibold text-stone-900">西班牙语：</p>
                                  <p className="mt-1 whitespace-pre-wrap break-words text-[15px] font-medium leading-6 text-stone-950">{spanishDisplay || "尚未生成"}</p>
                                </div>
                                {item.generationStatus === "error" ? <p className="text-[13px] text-red-700">{item.generationError}</p> : null}
                                {item.generationStatus === "generating" ? <p className="text-[13px] text-emerald-700">正在生成这一条...</p> : null}
                            <div className="flex flex-wrap gap-2">
                              {!category.isLocked ? (
                                <button type="button" onClick={() => startEdit(category.id, item)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700">
                                  <Edit3 size={14} />
                                  编辑
                                </button>
                              ) : null}
                              {!category.isLocked ? (
                                <button type="button" disabled={!item.sourceText.trim() || item.generationStatus === "generating"} onClick={() => regenerateItem(category.id, item)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700 disabled:opacity-40">
                                  <RefreshCw size={14} />
                                  重新生成
                                </button>
                              ) : null}
                              <button type="button" disabled={!item.spanishText.trim()} onClick={() => props.onShowText(item.spanishText)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 text-[13px] font-semibold text-stone-900 disabled:opacity-40">
                                <Eye size={14} />
                                给对方看
                              </button>
                              <AudioPlayerButton text={item.spanishText} tts={props.tts} label="播放" variant="secondary" />
                              <button type="button" disabled={!item.sourceText.trim()} onClick={() => props.onReuseText(item.sourceText)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-[13px] font-semibold text-emerald-800 disabled:opacity-40">
                                <RotateCcw size={14} />
                                修改再用
                              </button>
                              <button type="button" onClick={() => updateItem(category.id, item.id, (current) => ({ ...current, status: current.status === "done" ? "pending" : "done", updatedAt: Date.now() }))} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-stone-700">
                                <Check size={14} />
                                {item.status === "done" ? "设为未完成" : "完成"}
                              </button>
                              {!category.isLocked ? (
                                <button type="button" onClick={() => updateCategory(category.id, (current) => ({ ...current, items: current.items.filter((currentItem) => currentItem.id !== item.id) }))} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-red-50 px-3 text-[13px] font-semibold text-red-700">
                                  <Trash2 size={14} />
                                  删除
                                </button>
                              ) : null}
                            </div>
                              </div>
                            </details>
                            );
                          })}
                        </div>
                      ) : null}
                </section>
              );
              })}
            </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {editing ? (
        <div className="fixed inset-0 z-50 flex items-end bg-stone-950/30 p-3 sm:items-center sm:justify-center">
          <section className="max-h-[88dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-[20px] bg-white p-4 shadow-2xl">
            <h3 className="text-[16px] font-semibold text-stone-950">编辑话术</h3>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-stone-700">话术标题</span>
              <input value={draftTitle} onChange={(event) => setDraftTitle(event.target.value)} className="min-h-11 w-full rounded-[14px] border border-stone-200 px-3 text-[15px] outline-none" />
            </label>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-stone-700">中文</span>
              <textarea value={draftSource} onChange={(event) => setDraftSource(event.target.value)} rows={4} className="w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6 outline-none" />
            </label>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-stone-700">English</span>
              <textarea value={draftEnglish} onChange={(event) => setDraftEnglish(event.target.value)} rows={4} className="w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6 outline-none" />
            </label>
            <label className="block space-y-1">
              <span className="text-[13px] font-semibold text-stone-700">Spanish</span>
              <textarea value={draftSpanish} onChange={(event) => setDraftSpanish(event.target.value)} rows={4} className="w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6 outline-none" />
            </label>
            <label className="flex min-h-10 items-center gap-2 text-[14px] font-medium text-stone-700">
              <input type="checkbox" checked={draftImportant} onChange={(event) => setDraftImportant(event.target.checked)} className="size-5 accent-stone-900" />
              重要
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing(null)} className="min-h-11 flex-1 rounded-full border border-stone-300 text-[14px] font-semibold text-stone-800">取消</button>
              <button type="button" onClick={saveEdit} className="min-h-11 flex-1 rounded-full bg-stone-950 text-[14px] font-semibold text-white">保存</button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
