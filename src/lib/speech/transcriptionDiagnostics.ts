export const TRANSCRIPTION_ERROR_CODES = [
  "MISSING_OPENAI_API_KEY",
  "NO_AUDIO_FILE",
  "EMPTY_AUDIO",
  "OPENAI_TRANSCRIPTION_FAILED",
  "UNSUPPORTED_AUDIO_FORMAT",
  "UPLOAD_FAILED",
  "UNKNOWN_TRANSCRIPTION_ERROR",
] as const;

export type TranscriptionErrorCode = (typeof TRANSCRIPTION_ERROR_CODES)[number];

export type TranscriptionErrorPayload = {
  error: {
    code: TranscriptionErrorCode;
    message: string;
  };
};

const ERROR_MESSAGES: Record<TranscriptionErrorCode, string> = {
  MISSING_OPENAI_API_KEY: "语音转写暂时不可用，请手动输入。",
  NO_AUDIO_FILE: "没有收到录音，请再试一次。",
  EMPTY_AUDIO: "没有录到声音，请再试一次。",
  OPENAI_TRANSCRIPTION_FAILED: "转写失败，请再试一次，也可以手动输入。",
  UNSUPPORTED_AUDIO_FORMAT: "录音格式暂时不支持，请再试一次。",
  UPLOAD_FAILED: "上传录音失败，请再试一次。",
  UNKNOWN_TRANSCRIPTION_ERROR: "这次没有转写成功，请再试一次。",
};

const SUPPORTED_AUDIO_TYPES = new Set(["audio/webm", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav"]);
const SUPPORTED_AUDIO_EXTENSIONS = [".webm", ".mp4", ".m4a", ".mp3", ".mpeg", ".wav"];

export function createTranscriptionErrorPayload(code: TranscriptionErrorCode): TranscriptionErrorPayload {
  return {
    error: {
      code,
      message: ERROR_MESSAGES[code],
    },
  };
}

export function getTranscriptionUserMessage(code: TranscriptionErrorCode | null | undefined) {
  if (!code) return ERROR_MESSAGES.UNKNOWN_TRANSCRIPTION_ERROR;
  return ERROR_MESSAGES[code] || ERROR_MESSAGES.UNKNOWN_TRANSCRIPTION_ERROR;
}

export function getTranscriptionErrorCode(value: unknown): TranscriptionErrorCode | null {
  if (typeof value !== "string") return null;
  return TRANSCRIPTION_ERROR_CODES.includes(value as TranscriptionErrorCode) ? (value as TranscriptionErrorCode) : null;
}

export function isSupportedAudioUpload(params: { type?: string; name?: string }) {
  const type = (params.type || "").split(";")[0].trim().toLowerCase();
  if (type && SUPPORTED_AUDIO_TYPES.has(type)) return true;

  const name = (params.name || "").toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((extension) => name.endsWith(extension));
}
