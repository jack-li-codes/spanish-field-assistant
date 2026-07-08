import type { GenerateSpanishResult } from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";

export async function generateSpanish(params: {
  sourceText: string;
  scenarioId: string;
  scenario?: Scenario;
  intentLanguage?: "zh-CN" | "en-US";
  variant?: "normal" | "shorter";
  signal?: AbortSignal;
}): Promise<GenerateSpanishResult> {
  const startedAt = Date.now();
  if (process.env.NODE_ENV === "development") {
    console.debug("[perf] generateSpanish request start", {
      at: startedAt,
      scenarioId: params.scenarioId,
      variant: params.variant || "normal",
      sourceLength: params.sourceText.length,
    });
  }

  const res = await fetch("/api/generate-spanish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal: params.signal,
  });

  if (!res.ok) {
    const message = await res.text();
    throw new Error(message || "生成西班牙语失败");
  }

  if (process.env.NODE_ENV === "development") {
    console.debug("[perf] generateSpanish complete", {
      at: Date.now(),
      durationMs: Date.now() - startedAt,
      scenarioId: params.scenarioId,
      variant: params.variant || "normal",
    });
  }

  return res.json();
}
