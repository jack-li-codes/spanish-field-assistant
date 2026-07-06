import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Scenario } from "@/lib/types/scenario";

export function ScenarioCard({ scenario }: { scenario: Scenario }) {
  return (
    <article className="group rounded-[18px] bg-white px-4 py-4 shadow-[0_1px_0_rgba(28,25,23,0.08),0_12px_30px_rgba(28,25,23,0.06)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold leading-6 text-stone-950">{scenario.name}</h2>
          <p className="mt-1 text-[14px] leading-5 text-stone-500">{scenario.summary}</p>
        </div>
        <Link
          href={`/conversation?scenario=${scenario.id}`}
          className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-stone-950 px-3 text-[13px] font-medium text-white"
        >
          进入
          <ArrowRight size={15} />
        </Link>
      </div>
    </article>
  );
}
