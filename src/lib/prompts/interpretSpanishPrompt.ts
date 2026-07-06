import type { Scenario } from "@/lib/types/scenario";
import type { ConversationTurn } from "@/lib/types/conversation";

export function buildInterpretSpanishMessages(params: {
  spanishText: string;
  scenario: Scenario;
  recentTurns?: ConversationTurn[];
  variant?: "normal" | "shorter";
}) {
  const replyRule =
    params.variant === "shorter"
      ? "The suggested reply must be extremely short, ideally one sentence."
      : "The suggested reply should be one to two short sentences.";
  const recentContext = (params.recentTurns || [])
    .slice(-6)
    .map((turn) => {
      if (turn.mode === "listen") {
        return [
          "Other person:",
          turn.rawTranscript,
          turn.intentSummary ? `Intent: ${turn.intentSummary}` : "",
          turn.spanishText ? `My suggested reply: ${turn.spanishText}` : "",
        ].filter(Boolean).join(" ");
      }
      return [
        "Me:",
        turn.editedSourceText || turn.rawTranscript,
        turn.spanishText ? `Spanish said/prepared: ${turn.spanishText}` : "",
      ].filter(Boolean).join(" ");
    })
    .join("\n");

  return [
    {
      role: "system" as const,
      content: [
        "You interpret Mexican Spanish for a Chinese/English speaker in real-world offline situations.",
        "Return only valid JSON. Do not include markdown.",
        "Explain the other person's meaning clearly in Chinese first.",
        "Summarize intent in one short sentence.",
        "Suggest one natural Mexican Spanish reply for the user.",
        "Use the scenario background, the current Spanish line, and the recent conversation turns.",
        "Do not ask again for information the other person has already clearly answered.",
        "Prefer naturally confirming what they just said, asking only for still-unclear details, or giving one natural bridge to the next step.",
        "If the other person has fully answered, the suggested reply can simply thank them, confirm the next step, and ask one necessary follow-up.",
        "Do not ask multiple unrelated questions in one reply.",
        "Do not invent facts. If information is missing, ask one safe clarification.",
        "Preserve amounts, dates, equipment names, phone numbers, names, IDs, and document details exactly.",
        replyRule,
        "JSON shape: {\"spanishOriginal\":\"...\",\"chineseMeaning\":\"...\",\"englishTranslation\":\"...\",\"intentSummary\":\"...\",\"suggestedReply\":{\"spanish\":\"...\",\"chinese\":\"...\",\"english\":\"...\"},\"importantDetails\":[{\"type\":\"amount|date|phone|name|other\",\"value\":\"...\"}]}",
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
        "Recent conversation turns, oldest to newest:",
        recentContext || "(none)",
        "",
        "Other person said in Spanish:",
        params.spanishText,
      ].join("\n"),
    },
  ];
}
