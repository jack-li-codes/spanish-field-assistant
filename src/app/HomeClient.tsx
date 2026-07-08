"use client";

import Link from "next/link";
import { ArrowRight, Plus, Search, Mic } from "lucide-react";
import { useEffect, useState } from "react";
import { useScenarioLibrary } from "@/lib/storage/scenarioLibrary";
import { saveCurrentScenarioId } from "@/lib/storage/scenarioStorage";
import type { Scenario } from "@/lib/types/scenario";
import { ScenarioEditor } from "@/components/scenario/ScenarioEditor";

function CompactScenario({ scenario, onEdit, onUse }: { scenario: Scenario; onEdit: () => void; onUse: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[16px] bg-white px-3 py-3 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold text-stone-950">{scenario.name}</p>
        <p className="truncate text-[13px] text-stone-500">{scenario.summary || scenario.background[0] || "无背景"}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={onEdit} className="rounded-full bg-stone-100 px-3 py-1.5 text-[12px] font-medium text-stone-700">
          编辑
        </button>
        <Link href={`/conversation?scenario=${scenario.id}`} onClick={onUse} className="rounded-full bg-stone-950 px-3 py-1.5 text-[12px] font-medium text-white">
          进入
        </Link>
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <main className="min-h-dvh bg-[#fbfaf7] px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8 text-stone-950">
      <section className="mx-auto max-w-3xl">
        <div className="h-14 rounded-full bg-stone-200/70" />
        <div className="mt-3 h-12 rounded-[16px] bg-white shadow-[0_1px_0_rgba(28,25,23,0.08)]" />
      </section>
    </main>
  );
}

export function HomeClient() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  if (!mounted) {
    if (process.env.NODE_ENV === "development") {
      console.log("[hydrate] HomeClient render " + JSON.stringify({ mounted: false, loaded: false, scenariosLength: 0 }));
    }
    return <HomeSkeleton />;
  }

  return <HydratedHomeClient />;
}

function HydratedHomeClient() {
  const { activeScenarios, hasHydrated: loaded, upsertScenario, markUsed, archiveScenario, deleteScenario } = useScenarioLibrary();
  const [selectedId, setSelectedId] = useState("free-talk");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Scenario | undefined | null>(null);
  const [isRecentExpanded, setIsRecentExpanded] = useState(false);

  if (!loaded) {
    if (process.env.NODE_ENV === "development") {
      console.log("[hydrate] HomeClient render " + JSON.stringify({ mounted: true, loaded: false, scenariosLength: 0 }));
    }
    return <HomeSkeleton />;
  }

  const selected = activeScenarios.find((scenario) => scenario.id === selectedId) || activeScenarios[0];
  const filtered = activeScenarios.filter((scenario) => `${scenario.name} ${scenario.summary} ${scenario.background.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const recent = activeScenarios.filter((scenario) => scenario.lastUsedAt).slice(0, 3);
  const recentItems = recent.length ? recent : activeScenarios.slice(0, 3);

  if (process.env.NODE_ENV === "development") {
    console.log("[hydrate] HomeClient render " + JSON.stringify({ mounted: true, loaded, scenariosLength: activeScenarios.length }));
  }

  return (
    <main className="min-h-dvh bg-[#fbfaf7] px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8 text-stone-950">
      <section className="mx-auto max-w-3xl">
        <section className="grid grid-cols-[minmax(0,1fr)_56px] gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(180px,1fr)_56px]">
          <Link
            href="/conversation?scenario=free-talk"
            onClick={() => {
              saveCurrentScenarioId("free-talk");
              markUsed("free-talk");
            }}
            className="col-span-2 flex min-h-14 items-center justify-center gap-2 rounded-full bg-stone-950 px-5 text-[16px] font-semibold text-white shadow-[0_16px_36px_rgba(28,25,23,0.16)] sm:col-span-1"
          >
            <Mic size={19} />
            开始自由对话
          </Link>
          <select value={selected?.id || ""} onChange={(event) => setSelectedId(event.target.value)} className="min-h-14 min-w-0 rounded-full border border-stone-200 bg-white px-4 text-[15px] font-medium text-stone-900 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
            {activeScenarios.map((scenario) => (
              <option key={scenario.id} value={scenario.id}>{scenario.name}</option>
            ))}
          </select>
          <Link
            href={`/conversation?scenario=${selected?.id || "free-talk"}`}
            aria-label="使用当前场景开始"
            title="使用当前场景开始"
            onClick={() => {
              if (!selected) return;
              saveCurrentScenarioId(selected.id);
              markUsed(selected.id);
            }}
            className="flex min-h-14 w-14 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-900 shadow-[0_1px_0_rgba(28,25,23,0.08)]"
          >
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
        </section>

        <section className="mt-5 rounded-[16px] bg-white px-3 py-2.5 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
            <h2 className="text-[15px] font-semibold text-stone-700">最近使用（{recentItems.length}）</h2>
            <button
              type="button"
              onClick={() => setIsRecentExpanded((value) => !value)}
              className="text-[13px] font-semibold text-stone-700 underline underline-offset-2"
            >
              {isRecentExpanded ? "收起" : "展开"}
            </button>
          </div>
          {isRecentExpanded ? (
            <div className="mt-3 space-y-3">
              <div className="space-y-2">
                {recentItems.map((scenario) => (
                  <CompactScenario
                    key={scenario.id}
                    scenario={scenario}
                    onEdit={() => setEditing(scenario)}
                    onUse={() => {
                      saveCurrentScenarioId(scenario.id);
                      markUsed(scenario.id);
                    }}
                  />
                ))}
              </div>

              <details className="rounded-[14px] bg-stone-50 px-3 py-3">
                <summary className="cursor-pointer text-[14px] font-semibold text-stone-700">选择场景</summary>
                <div className="mt-3 space-y-3">
                  <button type="button" onClick={() => setEditing(undefined)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700">
                    <Plus size={14} /> 新建场景
                  </button>
                  <label className="flex min-h-11 items-center gap-2 rounded-[14px] border border-stone-200 bg-white px-3">
                    <Search size={16} className="text-stone-400" />
                    <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索场景" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
                  </label>
                  {filtered.map((scenario) => (
                    <div key={scenario.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 first:border-t-0 first:pt-0">
                      <button type="button" onClick={() => setSelectedId(scenario.id)} className="min-w-0 flex-1 text-left">
                        <p className="truncate text-[14px] font-medium text-stone-900">{scenario.name}</p>
                        <p className="truncate text-[12px] text-stone-500">{scenario.summary}</p>
                      </button>
                      <button type="button" onClick={() => setEditing(scenario)} className="rounded-full bg-white px-2.5 py-1 text-[12px] text-stone-700">编辑</button>
                      <button type="button" onClick={() => archiveScenario(scenario.id)} className="rounded-full bg-white px-2.5 py-1 text-[12px] text-stone-700">归档</button>
                      <button type="button" onClick={() => deleteScenario(scenario.id)} className="rounded-full bg-red-50 px-2.5 py-1 text-[12px] text-red-700">删除</button>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          ) : null}
        </section>
      </section>

      {editing !== null ? (
        <ScenarioEditor
          scenario={editing}
          onCancel={() => setEditing(null)}
          onSave={(scenario) => {
            const saved = upsertScenario(scenario);
            setSelectedId(saved.id);
            setEditing(null);
          }}
        />
      ) : null}
    </main>
  );
}
