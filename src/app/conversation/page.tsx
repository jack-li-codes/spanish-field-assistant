import { Suspense } from "react";
import { ConversationClient } from "@/app/conversation/ConversationClient";

export default async function ConversationPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string }>;
}) {
  const params = await searchParams;
  const scenarioId = params.scenario || "free-talk";

  return (
    <Suspense fallback={<div className="p-6 text-stone-700">正在载入现场助手...</div>}>
      <ConversationClient key={scenarioId} scenarioId={scenarioId} />
    </Suspense>
  );
}
