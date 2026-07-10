"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  canStartMediaRecorderSession,
  getMediaRecorderFailureState,
} from "@/lib/speech/mediaRecorderTranscriptionLifecycle";
import {
  getTranscriptionErrorCode,
  getTranscriptionUserMessage,
  type TranscriptionErrorCode,
} from "@/lib/speech/transcriptionDiagnostics";
import type { LanguageCode } from "@/lib/types/conversation";

export type MediaRecorderTranscriptionStatus = "idle" | "recording" | "transcribing" | "error";

export type MediaRecorderTranscriptionDebug = {
  audioBlobSize: number | null;
  audioMimeType: string | null;
  recordingStartTime: number | null;
  recordingStopTime: number | null;
  uploadStartedAt: number | null;
  uploadFinishedAt: number | null;
  transcriptionHttpStatus: number | null;
  transcriptionErrorCode: TranscriptionErrorCode | "CLIENT_RECORDER_ERROR" | null;
  transcriptionErrorMessage: string | null;
};

export type MediaRecorderTranscriptionProvider = {
  status: MediaRecorderTranscriptionStatus;
  transcript: string;
  error: string | null;
  isSupported: boolean;
  debug: MediaRecorderTranscriptionDebug;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  reset: () => void;
  consumeTranscript: () => string;
};

const TRANSCRIPTION_UNAVAILABLE = getTranscriptionUserMessage("MISSING_OPENAI_API_KEY");

const INITIAL_DEBUG: MediaRecorderTranscriptionDebug = {
  audioBlobSize: null,
  audioMimeType: null,
  recordingStartTime: null,
  recordingStopTime: null,
  uploadStartedAt: null,
  uploadFinishedAt: null,
  transcriptionHttpStatus: null,
  transcriptionErrorCode: null,
  transcriptionErrorMessage: null,
};

function getSupportedMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/mpeg"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

export function useMediaRecorderTranscriptionProvider(language: LanguageCode): MediaRecorderTranscriptionProvider {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const transcriptRef = useRef("");
  const sessionIdRef = useRef(0);
  const statusRef = useRef<MediaRecorderTranscriptionStatus>("idle");
  const debugRef = useRef<MediaRecorderTranscriptionDebug>(INITIAL_DEBUG);

  const [status, setStatus] = useState<MediaRecorderTranscriptionStatus>("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [debug, setDebug] = useState<MediaRecorderTranscriptionDebug>(INITIAL_DEBUG);

  const isSupported =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";

  const setRecorderStatus = useCallback((nextStatus: MediaRecorderTranscriptionStatus) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }, []);

  const updateDebug = useCallback((nextDebug: Partial<MediaRecorderTranscriptionDebug>) => {
    debugRef.current = {
      ...debugRef.current,
      ...nextDebug,
    };
    setDebug(debugRef.current);
  }, []);

  const stopStream = useCallback((stream?: MediaStream | null) => {
    const target = stream === undefined ? streamRef.current : stream;
    target?.getTracks().forEach((track) => track.stop());
    if (stream === undefined || streamRef.current === stream) {
      streamRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    sessionIdRef.current += 1;
    const recorder = recorderRef.current;
    const stream = streamRef.current;
    clearRecorderHandlers(recorder);
    if (recorder?.state === "recording") {
      try {
        recorder.stop();
      } catch {}
    }
    recorderRef.current = null;
    chunksRef.current = [];
    transcriptRef.current = "";
    setTranscript("");
    setError(null);
    setRecorderStatus("idle");
    updateDebug({
      transcriptionErrorCode: null,
      transcriptionErrorMessage: null,
    });
    stopStream(stream);
  }, [setRecorderStatus, stopStream, updateDebug]);

  const consumeTranscript = useCallback(() => {
    const next = transcriptRef.current.trim();
    if (!next) return "";
    transcriptRef.current = "";
    setTranscript("");
    return next;
  }, []);

  const transcribeBlob = useCallback(
    async (blob: Blob, sessionId: number) => {
      if (sessionIdRef.current !== sessionId) return;
      setRecorderStatus("transcribing");
      setError(null);
      updateDebug({
        audioBlobSize: blob.size,
        audioMimeType: blob.type || null,
        uploadStartedAt: Date.now(),
        uploadFinishedAt: null,
        transcriptionHttpStatus: null,
        transcriptionErrorCode: null,
        transcriptionErrorMessage: null,
      });

      try {
        const formData = new FormData();
        formData.set("audio", blob, `speech.${blob.type.includes("mp4") ? "mp4" : "webm"}`);
        formData.set("language", language);

        const response = await fetch("/api/transcribe", {
          method: "POST",
          body: formData,
        });
        updateDebug({
          uploadFinishedAt: Date.now(),
          transcriptionHttpStatus: response.status,
        });

        if (!response.ok) {
          const transcriptionError = await readTranscriptionError(response);
          throw new TranscriptionRequestError(transcriptionError.message, transcriptionError.code);
        }

        const data = (await response.json()) as { text?: string };
        const text = String(data.text || "").trim();
        if (!text) {
          throw new TranscriptionRequestError("没有听到内容，请再试一次", "EMPTY_AUDIO");
        }

        if (sessionIdRef.current !== sessionId) return;
        transcriptRef.current = text;
        setTranscript(text);
        setRecorderStatus("idle");
      } catch (transcriptionError) {
        if (sessionIdRef.current !== sessionId) return;
        const nextError = normalizeTranscriptionError(transcriptionError);
        const failureState = getMediaRecorderFailureState(nextError.code);
        setError(failureState.message);
        updateDebug({
          uploadFinishedAt: debugRef.current.uploadFinishedAt || Date.now(),
          transcriptionErrorCode: nextError.code,
          transcriptionErrorMessage: failureState.message,
        });
        setRecorderStatus(failureState.status);
      } finally {
        if (sessionIdRef.current === sessionId) {
          stopStream();
          clearRecorderHandlers(recorderRef.current);
          recorderRef.current = null;
          chunksRef.current = [];
        }
      }
    },
    [language, setRecorderStatus, stopStream, updateDebug]
  );

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      const message = TRANSCRIPTION_UNAVAILABLE;
      setError(message);
      updateDebug({
        transcriptionErrorCode: "CLIENT_RECORDER_ERROR",
        transcriptionErrorMessage: message,
      });
      setRecorderStatus("idle");
      return;
    }
    if (
      !canStartMediaRecorderSession({
        recorderState: recorderRef.current?.state || "none",
        status: statusRef.current,
      })
    ) {
      return;
    }

    setError(null);
    transcriptRef.current = "";
    setTranscript("");
    chunksRef.current = [];
    const sessionId = sessionIdRef.current + 1;
    sessionIdRef.current = sessionId;
    updateDebug({
      ...INITIAL_DEBUG,
      recordingStartTime: Date.now(),
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sessionIdRef.current !== sessionId) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      const mimeType = getSupportedMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      chunksRef.current = chunks;

      recorder.ondataavailable = (event) => {
        if (sessionIdRef.current === sessionId && event.data.size > 0) chunks.push(event.data);
      };

      recorder.onerror = () => {
        if (sessionIdRef.current !== sessionId) return;
        const message = "录音失败，请重试或手动输入。";
        setError(message);
        updateDebug({
          recordingStopTime: Date.now(),
          transcriptionErrorCode: "CLIENT_RECORDER_ERROR",
          transcriptionErrorMessage: message,
        });
        setRecorderStatus("idle");
        clearRecorderHandlers(recorder);
        recorderRef.current = null;
        stopStream(stream);
      };

      recorder.onstop = () => {
        const recordingStopTime = Date.now();
        if (sessionIdRef.current !== sessionId) {
          clearRecorderHandlers(recorder);
          stopStream(stream);
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        updateDebug({
          audioBlobSize: blob.size,
          audioMimeType: blob.type || null,
          recordingStopTime,
        });
        clearRecorderHandlers(recorder);
        if (!blob.size) {
          setError("没有录到声音，请再试一次");
          setRecorderStatus("idle");
          stopStream(stream);
          recorderRef.current = null;
          updateDebug({
            transcriptionErrorCode: "EMPTY_AUDIO",
            transcriptionErrorMessage: "没有录到声音，请再试一次",
          });
          return;
        }
        void transcribeBlob(blob, sessionId);
      };

      recorder.start();
      setRecorderStatus("recording");
    } catch {
      if (sessionIdRef.current !== sessionId) return;
      const message = "无法使用麦克风，请允许权限后重试。";
      setError(message);
      updateDebug({
        recordingStopTime: Date.now(),
        transcriptionErrorCode: "CLIENT_RECORDER_ERROR",
        transcriptionErrorMessage: message,
      });
      setRecorderStatus("idle");
      stopStream();
    }
  }, [isSupported, setRecorderStatus, stopStream, transcribeBlob, updateDebug]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
      return;
    }
    stopStream();
    setRecorderStatus("idle");
  }, [setRecorderStatus, stopStream]);

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  return {
    status,
    transcript,
    error,
    isSupported,
    debug,
    startRecording,
    stopRecording,
    reset,
    consumeTranscript,
  };
}

function clearRecorderHandlers(recorder: MediaRecorder | null) {
  if (!recorder) return;
  recorder.ondataavailable = null;
  recorder.onerror = null;
  recorder.onstop = null;
}

class TranscriptionRequestError extends Error {
  code: TranscriptionErrorCode;

  constructor(message: string, code: TranscriptionErrorCode) {
    super(message);
    this.code = code;
  }
}

export function mapTranscriptionErrorCodeToUserMessage(code: TranscriptionErrorCode | null | undefined) {
  return getTranscriptionUserMessage(code);
}

function normalizeTranscriptionError(error: unknown): {
  code: TranscriptionErrorCode | "CLIENT_RECORDER_ERROR" | null;
  message: string;
} {
  if (error instanceof TranscriptionRequestError) {
    return {
      code: error.code,
      message: getTranscriptionUserMessage(error.code),
    };
  }

  if (error instanceof TypeError) {
    return {
      code: "UPLOAD_FAILED",
      message: getTranscriptionUserMessage("UPLOAD_FAILED"),
    };
  }

  if (error instanceof Error) {
    return {
      code: null,
      message: error.message || getTranscriptionUserMessage("UNKNOWN_TRANSCRIPTION_ERROR"),
    };
  }

  return {
    code: null,
    message: getTranscriptionUserMessage("UNKNOWN_TRANSCRIPTION_ERROR"),
  };
}

async function readTranscriptionError(response: Response): Promise<{ code: TranscriptionErrorCode; message: string }> {
  try {
    const data = (await response.json()) as { error?: { code?: string; message?: string } };
    const code = getTranscriptionErrorCode(data.error?.code) || "UNKNOWN_TRANSCRIPTION_ERROR";
    return {
      code,
      message: data.error?.message || getTranscriptionUserMessage(code),
    };
  } catch {
    return {
      code: "UNKNOWN_TRANSCRIPTION_ERROR",
      message: getTranscriptionUserMessage("UNKNOWN_TRANSCRIPTION_ERROR"),
    };
  }
}
