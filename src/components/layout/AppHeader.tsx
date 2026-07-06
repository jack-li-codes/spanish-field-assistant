import Link from "next/link";
import { ArrowLeft, MoreHorizontal } from "lucide-react";

export function AppHeader(props: {
  title: string;
  subtitle?: string;
  backHref?: string;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#fbfaf7]/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {props.backHref ? (
            <Link
              href={props.backHref}
              className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100"
              aria-label="返回"
            >
              <ArrowLeft size={20} />
            </Link>
          ) : null}
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold tracking-normal text-stone-950">
              {props.title}
            </h1>
            {props.subtitle ? (
              <p className="truncate text-[13px] leading-5 text-stone-500">{props.subtitle}</p>
            ) : null}
          </div>
        </div>
        <button
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100"
          aria-label="更多"
          type="button"
        >
          <MoreHorizontal size={21} />
        </button>
      </div>
    </header>
  );
}
