import type { ConversationTurn, InterpretSpanishResult } from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";

export async function interpretSpanish(params: {
  spanishText: string;
  scenarioId: string;
  scenario?: Scenario;
  recentTurns?: ConversationTurn[];
  variant?: "normal" | "shorter";
  signal?: AbortSignal;
}): Promise<InterpretSpanishResult> {
  const res = await fetch("/api/interpret-spanish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: params.signal,
  });

  if (!res.ok) {
    const message = await res.text();
    throw new Error(message || "理解西班牙语失败");
  }

  return res.json();
}
