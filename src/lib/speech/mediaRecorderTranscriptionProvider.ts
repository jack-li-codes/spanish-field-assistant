"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LanguageCode } from "@/lib/types/conversation";

export type MediaRecorderTranscriptionStatus = "idle" | "recording" | "transcribing" | "error";

export type MediaRecorderTranscriptionProvider = {
  status: MediaRecorderTranscriptionStatus;
  transcript: string;
  error: string | null;
  isSupported: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  reset: () => void;
  consumeTranscript: () => string;
};

const TRANSCRIPTION_UNAVAILABLE = "语音转写暂时不可用，请手动输入。";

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

  const [status, setStatus] = useState<MediaRecorderTranscriptionStatus>("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isSupported =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";

  const setRecorderStatus = useCallback((nextStatus: MediaRecorderTranscriptionStatus) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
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
    stopStream(stream);
  }, [setRecorderStatus, stopStream]);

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

      try {
        const formData = new FormData();
        formData.set("audio", blob, `speech.${blob.type.includes("mp4") ? "mp4" : "webm"}`);
        formData.set("language", language);

        const response = await fetch("/api/transcribe", {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const message = await readTranscriptionError(response);
          throw new Error(message || TRANSCRIPTION_UNAVAILABLE);
        }

        const data = (await response.json()) as { text?: string };
        const text = String(data.text || "").trim();
        if (!text) {
          throw new Error("没有听到内容，请再试一次");
        }

        if (sessionIdRef.current !== sessionId) return;
        transcriptRef.current = text;
        setTranscript(text);
        setRecorderStatus("idle");
      } catch (transcriptionError) {
        if (sessionIdRef.current !== sessionId) return;
        setError(transcriptionError instanceof Error ? transcriptionError.message : TRANSCRIPTION_UNAVAILABLE);
        setRecorderStatus("error");
      } finally {
        if (sessionIdRef.current === sessionId) {
          stopStream();
          recorderRef.current = null;
          chunksRef.current = [];
        }
      }
    },
    [language, setRecorderStatus, stopStream]
  );

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError(TRANSCRIPTION_UNAVAILABLE);
      setRecorderStatus("error");
      return;
    }
    if (recorderRef.current?.state === "recording" || statusRef.current === "transcribing") return;

    setError(null);
    transcriptRef.current = "";
    setTranscript("");
    chunksRef.current = [];
    const sessionId = sessionIdRef.current + 1;
    sessionIdRef.current = sessionId;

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
        setError("录音失败，请重试或手动输入。");
        setRecorderStatus("error");
        stopStream(stream);
      };

      recorder.onstop = () => {
        if (sessionIdRef.current !== sessionId) {
          stopStream(stream);
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) {
          setError("没有录到声音，请再试一次");
          setRecorderStatus("idle");
          stopStream(stream);
          return;
        }
        void transcribeBlob(blob, sessionId);
      };

      recorder.start();
      setRecorderStatus("recording");
    } catch {
      if (sessionIdRef.current !== sessionId) return;
      setError("无法使用麦克风，请允许权限后重试。");
      setRecorderStatus("error");
      stopStream();
    }
  }, [isSupported, setRecorderStatus, stopStream, transcribeBlob]);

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
    startRecording,
    stopRecording,
    reset,
    consumeTranscript,
  };
}

async function readTranscriptionError(response: Response) {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || TRANSCRIPTION_UNAVAILABLE;
  } catch {
    return TRANSCRIPTION_UNAVAILABLE;
  }
}
