import { ChevronDown } from "lucide-react";
import type { Scenario } from "@/lib/types/scenario";

export function ScenarioContext({ scenario, onEdit }: { scenario: Scenario; onEdit?: () => void }) {
  return (
    <details className="rounded-[18px] bg-white px-4 py-3 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-medium text-stone-700">
        <span>已载入相关背景</span>
        <ChevronDown size={18} className="text-stone-400" />
      </summary>
      <div className="mt-3 border-t border-stone-100 pt-3">
        <p className="text-[13px] font-semibold text-stone-950">{scenario.name}</p>
        {onEdit ? (
          <button type="button" onClick={onEdit} className="mt-2 min-h-10 rounded-full bg-stone-100 px-3 text-[12px] font-medium text-stone-700">
            编辑背景
          </button>
        ) : null}
        <ul className="mt-2 space-y-1.5">
          {scenario.background.map((item) => (
            <li key={item} className="text-[13px] leading-5 text-stone-600">
              {item}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
