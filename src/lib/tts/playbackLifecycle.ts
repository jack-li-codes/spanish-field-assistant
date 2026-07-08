export type PlaybackMode = "play-only" | "play-then-listen";
export type PlaybackEvent = "click" | "start" | "end" | "error" | "cancel";

export type PlaybackDecisionInput = {
  mode: PlaybackMode;
  event: PlaybackEvent;
  isCurrentSession: boolean;
  hasStarted: boolean;
  wasCanceled: boolean;
};

export type PlaybackDecision = {
  shouldSwitchToListen: boolean;
  canRetry: boolean;
};

export function shouldAcceptPlaybackEvent(activePlaybackId: number, eventPlaybackId: number) {
  return activePlaybackId === eventPlaybackId;
}

export function getPlaybackDecision(input: PlaybackDecisionInput): PlaybackDecision {
  if (!input.isCurrentSession || input.wasCanceled) {
    return { shouldSwitchToListen: false, canRetry: true };
  }

  if (input.event === "error") {
    return { shouldSwitchToListen: false, canRetry: true };
  }

  if (input.event !== "end") {
    return { shouldSwitchToListen: false, canRetry: input.event !== "start" };
  }

  return {
    shouldSwitchToListen: input.mode === "play-then-listen" && input.hasStarted,
    canRetry: true,
  };
}

export function isGeneratedReplyCurrent(generatedSourceText: string | undefined, currentDraft: string) {
  return Boolean(generatedSourceText?.trim()) && generatedSourceText?.trim() === currentDraft.trim();
}

export function isPlaybackActiveForText(status: string, preparedText: string | null, text: string) {
  return preparedText === text.trim() && (status === "preparing" || status === "playing");
}
