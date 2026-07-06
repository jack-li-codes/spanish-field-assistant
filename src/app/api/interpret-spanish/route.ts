import { NextResponse } from "next/server";
import { buildInterpretSpanishMessages } from "@/lib/prompts/interpretSpanishPrompt";
import { getScenarioById } from "@/lib/scenarios";
import { requestOpenAIJson } from "@/lib/server/openaiJson";
import type { ConversationTurn, InterpretSpanishResult } from "@/lib/types/conversation";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const spanishText = String(body.spanishText || "").trim();
    const scenario = body.scenario?.id ? body.scenario : getScenarioById(String(body.scenarioId || ""));
    const variant = body.variant === "shorter" ? "shorter" : "normal";
    const recentTurns: ConversationTurn[] = Array.isArray(body.recentTurns)
      ? body.recentTurns.slice(-6)
      : [];

    if (!spanishText) {
      return NextResponse.json({ error: "Missing spanishText" }, { status: 400 });
    }

    const result = await requestOpenAIJson<InterpretSpanishResult>(
      buildInterpretSpanishMessages({ spanishText, scenario, recentTurns, variant })
    );

    return NextResponse.json({
      spanishOriginal: result.spanishOriginal || spanishText,
      chineseMeaning: result.chineseMeaning || "",
      englishTranslation: result.englishTranslation || "",
      intentSummary: result.intentSummary || "",
      suggestedReply: {
        spanish: result.suggestedReply?.spanish || "",
        chinese: result.suggestedReply?.chinese || "",
        english: result.suggestedReply?.english || "",
      },
      importantDetails: Array.isArray(result.importantDetails) ? result.importantDetails : [],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
