import {
  getTranscriptionUserMessage,
  type TranscriptionErrorCode,
} from "@/lib/speech/transcriptionDiagnostics";

export type MediaRecorderTranscriptionLifecycleStatus = "idle" | "starting" | "recording" | "transcribing" | "error";

export function canStartMediaRecorderSession(params: {
  recorderState: RecordingState | "none";
  status: MediaRecorderTranscriptionLifecycleStatus;
}) {
  return params.recorderState !== "recording" && params.status === "idle";
}

export function getMediaRecorderFailureState(code: TranscriptionErrorCode | "CLIENT_RECORDER_ERROR" | null) {
  return {
    status: "idle" as const,
    message:
      code === "CLIENT_RECORDER_ERROR"
        ? "录音失败，请重试或手动输入。"
        : getTranscriptionUserMessage(code || "UNKNOWN_TRANSCRIPTION_ERROR"),
  };
}

export function getVisibleListenDraftFromMobileTranscript(params: {
  currentDraft: string;
  transcript: string;
}) {
  const transcript = params.transcript.trim();
  if (!transcript) {
    return {
      nextDraft: params.currentDraft,
      shouldInterpret: false,
    };
  }

  return {
    nextDraft: transcript,
    shouldInterpret: true,
  };
}

export function getMobileTranscriptTextareaUpdate(params: {
  currentDraft: string;
  transcript: string;
  now: number;
  debugSpeechEnabled?: boolean;
}) {
  const next = getVisibleListenDraftFromMobileTranscript(params);
  return {
    ...next,
    debug: {
      lastMobileTranscriptionText: params.transcript.trim(),
      transcriptionTextWasWrittenToTextarea: next.shouldInterpret,
      textareaSetterCalledAt: next.shouldInterpret ? params.now : null,
    },
  };
}

export function getMobileTranscriptFallbackText(transcript: string) {
  return transcript.trim();
}
