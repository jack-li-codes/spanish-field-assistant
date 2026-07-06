import type { ImportantDetail } from "@/lib/types/conversation";

export function ImportantDetails({ details }: { details?: ImportantDetail[] }) {
  if (!details?.length) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {details.map((detail, index) => (
        <span
          key={`${detail.type}-${detail.value}-${index}`}
          className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[12px] font-medium text-amber-900"
        >
          {detail.value}
        </span>
      ))}
    </div>
  );
}
