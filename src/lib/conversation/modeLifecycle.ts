export type ConversationWorkMode = "listen" | "speak";

export function getInitialConversationMode(input: {
  initialMode?: ConversationWorkMode;
  savedMode: ConversationWorkMode;
  hasStarted: boolean;
}) {
  if (input.initialMode) return input.initialMode;
  return input.hasStarted ? input.savedMode : null;
}
