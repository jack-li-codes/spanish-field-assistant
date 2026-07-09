import { Suspense } from "react";
import { ConversationClient } from "@/app/conversation/ConversationClient";

export default async function ConversationPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string; initialMode?: string; autoStart?: string }>;
}) {
  const params = await searchParams;
  const scenarioId = params.scenario || "free-talk";
  const requestedMode = params.initialMode || params.autoStart;
  const initialMode = requestedMode === "speak" || requestedMode === "listen" ? requestedMode : undefined;

  return (
    <Suspense fallback={<div className="p-6 text-stone-700">正在载入现场助手...</div>}>
      <ConversationClient key={`${scenarioId}-${initialMode || "manual"}`} scenarioId={scenarioId} initialMode={initialMode} />
    </Suspense>
  );
}
