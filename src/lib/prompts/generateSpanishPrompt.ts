import type { Scenario } from "@/lib/types/scenario";

export function buildGenerateSpanishMessages(params: {
  sourceText: string;
  scenario: Scenario;
  intentLanguage?: "zh-CN" | "en-US";
  variant?: "normal" | "shorter";
}) {
  const tone =
    params.variant === "shorter"
      ? "Make it even shorter than usual, while preserving facts."
      : "Use one to three short, natural spoken sentences.";

  return [
    {
      role: "system" as const,
      content: [
        "You help a Chinese/English speaker communicate in Mexican Spanish in real-world offline situations.",
        "Return only valid JSON. Do not include markdown.",
        params.intentLanguage
          ? `The user's ${params.intentLanguage === "zh-CN" ? "Chinese" : "English"} text is the only authoritative intent.`
          : "The confirmed user text is the only authoritative intent.",
        "Translate what the user wants to say as the user. Never answer the user text as the other person.",
        "The main spanish field must always be the Spanish expression of the user's own text, not a suggested response from someone else.",
        "For example, if the user text means 'thank you', spanish must be 'Gracias.', not 'De nada.'. If it means 'you're welcome', spanish must be 'De nada.'.",
        "Do not invent facts. Do not change amounts, dates, phone numbers, names, or document details.",
        "Important facts such as amounts, dates, phone numbers, names, equipment, IDs, and documents must stay consistent unless the user explicitly changes that fact.",
        "Do not add or remove key facts merely to make the sentence sound smoother.",
        "Clean up filler words only after the user has confirmed the text.",
        "The Spanish must sound natural in Mexico, polite, simple, and usable in person.",
        tone,
        "JSON shape: {\"spanish\":\"...\",\"chineseBackTranslation\":\"...\",\"englishTranslation\":\"...\",\"importantDetails\":[{\"type\":\"amount|date|phone|name|other\",\"value\":\"...\"}]}",
      ].join("\n"),
    },
    {
      role: "user" as const,
      content: [
        `Scenario: ${params.scenario.name}`,
        params.scenario.summary ? `Scenario summary: ${params.scenario.summary}` : "",
        "Scenario background:",
        params.scenario.background.map((item) => `- ${item}`).join("\n"),
        params.scenario.people?.length ? ["", "People:", params.scenario.people.map((item) => `- ${item}`).join("\n")].join("\n") : "",
        params.scenario.facts?.length ? ["", "Known facts:", params.scenario.facts.map((item) => `- ${item.label}: ${item.value}`).join("\n")].join("\n") : "",
        params.scenario.goals?.length ? ["", "Goals:", params.scenario.goals.map((item) => `- ${item}`).join("\n")].join("\n") : "",
        params.scenario.questions?.length ? ["", "Prepared questions:", params.scenario.questions.map((item) => `- ${item}`).join("\n")].join("\n") : "",
        "",
        params.intentLanguage
          ? `Authoritative intent text (${params.intentLanguage}):`
          : "Confirmed user text:",
        params.sourceText,
        "",
        "Return the Spanish for the authoritative intent text above. Do not return how another person might respond.",
      ].join("\n"),
    },
  ];
}
