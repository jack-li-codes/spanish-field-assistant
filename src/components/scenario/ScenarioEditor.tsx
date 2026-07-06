"use client";

import { useMemo, useState } from "react";
import type { Scenario } from "@/lib/types/scenario";

function linesToArray(value: string) {
  return value.split("\n").map((line) => line.trim()).filter(Boolean);
}

export function ScenarioEditor({
  scenario,
  onSave,
  onCancel,
}: {
  scenario?: Scenario;
  onSave: (scenario: Partial<Scenario>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(scenario?.name || "");
  const [summary, setSummary] = useState(scenario?.summary || "");
  const [background, setBackground] = useState((scenario?.background || []).join("\n"));
  const [people, setPeople] = useState((scenario?.people || []).join("\n"));
  const [goals, setGoals] = useState((scenario?.goals || []).join("\n"));
  const [questions, setQuestions] = useState((scenario?.questions || []).join("\n"));
  const [facts, setFacts] = useState((scenario?.facts || []).map((fact) => `${fact.label}: ${fact.value}`).join("\n"));
  const canSave = useMemo(() => name.trim().length > 0, [name]);

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-stone-950/25 px-3 pb-3 sm:items-center sm:justify-center">
      <section className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-[24px] bg-[#fbfaf7] p-4 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-stone-950">{scenario ? "编辑场景" : "新建场景"}</h2>
          <button type="button" onClick={onCancel} className="rounded-full bg-stone-100 px-3 py-1.5 text-[13px] font-medium text-stone-700">
            关闭
          </button>
        </div>

        <div className="space-y-3">
          <label className="block">
            <span className="text-[13px] font-medium text-stone-600">名称</span>
            <input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 min-h-11 w-full rounded-[14px] border border-stone-200 bg-white px-3 text-[15px] outline-none focus:border-stone-400" />
          </label>
          <label className="block">
            <span className="text-[13px] font-medium text-stone-600">背景说明</span>
            <textarea value={summary} onChange={(event) => setSummary(event.target.value)} rows={2} className="mt-1 max-h-32 min-h-16 w-full resize-none rounded-[14px] border border-stone-200 bg-white px-3 py-2 text-[15px] leading-6 outline-none focus:border-stone-400" />
          </label>
          <label className="block">
            <span className="text-[13px] font-medium text-stone-600">背景要点（一行一条）</span>
            <textarea value={background} onChange={(event) => setBackground(event.target.value)} rows={4} className="mt-1 max-h-44 min-h-24 w-full resize-y rounded-[14px] border border-stone-200 bg-white px-3 py-2 text-[15px] leading-6 outline-none focus:border-stone-400" />
          </label>

          <details className="rounded-[16px] bg-white px-3 py-2">
            <summary className="cursor-pointer text-[13px] font-semibold text-stone-700">高级字段</summary>
            <div className="mt-3 space-y-3">
              <label className="block">
                <span className="text-[13px] font-medium text-stone-600">人物（一行一人）</span>
                <textarea value={people} onChange={(event) => setPeople(event.target.value)} rows={3} className="mt-1 max-h-36 min-h-16 w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6" />
              </label>
              <label className="block">
                <span className="text-[13px] font-medium text-stone-600">已知事实（例：费用: 1200 比索）</span>
                <textarea value={facts} onChange={(event) => setFacts(event.target.value)} rows={3} className="mt-1 max-h-36 min-h-16 w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6" />
              </label>
              <label className="block">
                <span className="text-[13px] font-medium text-stone-600">当前目标（一行一条）</span>
                <textarea value={goals} onChange={(event) => setGoals(event.target.value)} rows={3} className="mt-1 max-h-36 min-h-16 w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6" />
              </label>
              <label className="block">
                <span className="text-[13px] font-medium text-stone-600">预设问题（一行一条）</span>
                <textarea value={questions} onChange={(event) => setQuestions(event.target.value)} rows={3} className="mt-1 max-h-36 min-h-16 w-full rounded-[14px] border border-stone-200 px-3 py-2 text-[15px] leading-6" />
              </label>
            </div>
          </details>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            disabled={!canSave}
            onClick={() =>
              onSave({
                id: scenario?.id,
                name,
                summary,
                background: linesToArray(background),
                people: linesToArray(people),
                goals: linesToArray(goals),
                questions: linesToArray(questions),
                facts: linesToArray(facts).map((line) => {
                  const [label, ...rest] = line.split(":");
                  return { label: label?.trim() || "事实", value: rest.join(":").trim() || line };
                }),
                createdAt: scenario?.createdAt,
                lastUsedAt: scenario?.lastUsedAt,
                archived: scenario?.archived,
              })
            }
            className="min-h-12 flex-1 rounded-full bg-stone-950 px-5 text-[15px] font-semibold text-white disabled:opacity-40"
          >
            保存
          </button>
          <button type="button" onClick={onCancel} className="min-h-12 rounded-full border border-stone-300 px-5 text-[15px] font-semibold text-stone-800">
            取消
          </button>
        </div>
      </section>
    </div>
  );
}
