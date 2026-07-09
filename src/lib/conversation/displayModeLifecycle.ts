import type { ConversationMessageSource, CurrentDraftReply } from "@/lib/types/conversation";
import type { ConversationWorkMode } from "@/lib/conversation/modeLifecycle";

export type DraftCommitAction = "played" | "played-then-listen" | "shown" | "confirmed";

export type DisplayOverlayState = {
  text: string;
  returnMode: ConversationWorkMode | null;
};

export function createDisplayOverlayState(text: string, activeMode: ConversationWorkMode | null): DisplayOverlayState {
  return { text, returnMode: activeMode };
}

export function getModeAfterDraftCommit(
  activeMode: ConversationWorkMode | null,
  action: DraftCommitAction
) {
  if (activeMode === "speak" && (action === "played-then-listen" || action === "confirmed")) return "listen";
  return activeMode;
}

export function getMessageSourceForDraftCommit(action: DraftCommitAction): Extract<ConversationMessageSource, "played" | "shown" | "confirmed"> {
  return action === "played-then-listen" ? "played" : action;
}

export function canCommitDraftReply(draft: CurrentDraftReply | undefined) {
  return Boolean(draft?.spanish && !draft.acceptedMessageId);
}

export function getModeAfterDisplayClose(display: DisplayOverlayState | null, activeMode: ConversationWorkMode | null) {
  return display?.returnMode ?? activeMode;
}
