import { NextResponse } from "next/server";
import { buildGenerateSpanishMessages } from "@/lib/prompts/generateSpanishPrompt";
import { mapGenerateSpanishToUserIntent } from "@/lib/ai/generateSpanishResultMapping";
import { getScenarioById } from "@/lib/scenarios";
import { requestOpenAIJson } from "@/lib/server/openaiJson";
import type { GenerateSpanishResult } from "@/lib/types/conversation";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sourceText = String(body.sourceText || "").trim();
    const scenario = body.scenario?.id ? body.scenario : getScenarioById(String(body.scenarioId || ""));
    const intentLanguage = body.intentLanguage === "zh-CN" || body.intentLanguage === "en-US"
      ? body.intentLanguage
      : undefined;
    const variant = body.variant === "shorter" ? "shorter" : "normal";

    if (!sourceText) {
      return NextResponse.json({ error: "Missing sourceText" }, { status: 400 });
    }

    const result = await requestOpenAIJson<GenerateSpanishResult>(
      buildGenerateSpanishMessages({ sourceText, scenario, intentLanguage, variant })
    );

    const mappedResult = mapGenerateSpanishToUserIntent({
      sourceText,
      result: {
        spanish: result.spanish || "",
        chineseBackTranslation: result.chineseBackTranslation || "",
        englishTranslation: result.englishTranslation || "",
        importantDetails: Array.isArray(result.importantDetails) ? result.importantDetails : [],
      },
    });

    return NextResponse.json({
      spanish: mappedResult.spanish,
      chineseBackTranslation: mappedResult.chineseBackTranslation,
      englishTranslation: mappedResult.englishTranslation,
      importantDetails: mappedResult.importantDetails,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
