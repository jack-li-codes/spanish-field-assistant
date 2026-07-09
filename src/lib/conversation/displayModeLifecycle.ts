import type { ConversationMessageSource } from "@/lib/types/conversation";
import type { ConversationWorkMode } from "@/lib/conversation/modeLifecycle";

export type DisplayOverlayState = {
  text: string;
  returnMode: ConversationWorkMode | null;
};

export function createDisplayOverlayState(text: string, activeMode: ConversationWorkMode | null): DisplayOverlayState {
  return { text, returnMode: activeMode };
}

export function getModeAfterDraftCommit(
  activeMode: ConversationWorkMode | null,
  source: Extract<ConversationMessageSource, "played" | "shown" | "confirmed">
) {
  if (activeMode === "speak" && source !== "shown") return "listen";
  return activeMode;
}

export function getModeAfterDisplayClose(display: DisplayOverlayState | null, activeMode: ConversationWorkMode | null) {
  return display?.returnMode ?? activeMode;
}
