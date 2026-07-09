export function applyVoiceDictationText(input: {
  currentText: string;
  committedText: string;
  hasAppliedVoiceText: boolean;
}) {
  const committedText = input.committedText.trim();
  if (!committedText) return input.currentText;
  return input.hasAppliedVoiceText ? `${input.currentText.trim()} ${committedText}`.trim() : committedText;
}

export function clearVoiceDictationText() {
  return "";
}
