import type { GenerateSpanishResult } from "@/lib/types/conversation";

const USER_INTENT_TRANSLATIONS: Record<string, Pick<GenerateSpanishResult, "spanish" | "chineseBackTranslation" | "englishTranslation">> = {
  "谢谢": {
    spanish: "Gracias.",
    chineseBackTranslation: "谢谢。",
    englishTranslation: "Thank you.",
  },
  "谢谢。": {
    spanish: "Gracias.",
    chineseBackTranslation: "谢谢。",
    englishTranslation: "Thank you.",
  },
  "不客气": {
    spanish: "De nada.",
    chineseBackTranslation: "不客气。",
    englishTranslation: "You're welcome.",
  },
  "不客气。": {
    spanish: "De nada.",
    chineseBackTranslation: "不客气。",
    englishTranslation: "You're welcome.",
  },
  "请给我一杯水": {
    spanish: "Por favor, deme un vaso de agua.",
    chineseBackTranslation: "请给我一杯水。",
    englishTranslation: "Please give me a glass of water.",
  },
  "请给我一杯水。": {
    spanish: "Por favor, deme un vaso de agua.",
    chineseBackTranslation: "请给我一杯水。",
    englishTranslation: "Please give me a glass of water.",
  },
};

function normalizeIntentText(text: string) {
  return text.trim().replace(/\s+/g, "");
}

export function mapGenerateSpanishToUserIntent(params: {
  sourceText: string;
  result: GenerateSpanishResult;
}): GenerateSpanishResult {
  const fixedTranslation = USER_INTENT_TRANSLATIONS[normalizeIntentText(params.sourceText)];
  if (!fixedTranslation) return params.result;

  return {
    ...params.result,
    ...fixedTranslation,
  };
}
