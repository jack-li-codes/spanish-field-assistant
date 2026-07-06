"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TtsProvider, TtsStatus } from "@/lib/tts/types";

const USER_TTS_ERROR = "暂时无法播放语音，你仍可以把文字给对方看。";

export function useElevenLabsTts(): TtsProvider {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const cachedTextRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const [status, setStatus] = useState<TtsStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [preparedText, setPreparedText] = useState<string | null>(null);

  const isLatest = useCallback((requestId: number, text: string) => {
    return requestIdRef.current === requestId && cachedTextRef.current === text;
  }, []);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    audioRef.current = null;

    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.src = "";
      } catch {}
    }
  }, []);

  const revokeCachedUrl = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    stopPlayback();
    setStatus(urlRef.current ? "ready" : "idle");
  }, [stopPlayback]);

  const clear = useCallback(() => {
    requestIdRef.current += 1;
    try {
      abortRef.current?.abort();
    } catch {}
    abortRef.current = null;
    stopPlayback();
    revokeCachedUrl();
    cachedTextRef.current = null;
    setPreparedText(null);
    setError(null);
    setStatus("idle");
  }, [revokeCachedUrl, stopPlayback]);

  const prepare = useCallback(
    async (text: string) => {
      const cleanText = text.trim();
      if (!cleanText) {
        clear();
        return;
      }

      if (cachedTextRef.current === cleanText && urlRef.current) {
        setPreparedText(cleanText);
        setError(null);
        setStatus((current) => (current === "playing" ? "playing" : "ready"));
        return;
      }

      requestIdRef.current += 1;
      const requestId = requestIdRef.current;

      try {
        abortRef.current?.abort();
      } catch {}
      abortRef.current = null;
      stopPlayback();
      revokeCachedUrl();

      cachedTextRef.current = cleanText;
      setPreparedText(cleanText);
      setError(null);
      setStatus("preparing");

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleanText }),
          signal: abort.signal,
        });

        if (!isLatest(requestId, cleanText)) return;

        if (!res.ok) {
          try {
            const data = await res.json();
            if (data?.details) console.error("[TTS] ElevenLabs details:", data.details);
          } catch {
            const details = await res.text();
            if (details) console.error("[TTS] Non-JSON error:", details);
          }
          throw new Error(USER_TTS_ERROR);
        }

        const blob = await res.blob();
        if (!isLatest(requestId, cleanText)) return;

        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setPreparedText(cleanText);
        setError(null);
        setStatus("ready");
      } catch (prepareError) {
        if ((prepareError as Error).name === "AbortError") return;
        if (!isLatest(requestId, cleanText)) return;
        setError(USER_TTS_ERROR);
        setStatus("error");
      } finally {
        if (isLatest(requestId, cleanText)) abortRef.current = null;
      }
    },
    [clear, isLatest, revokeCachedUrl, stopPlayback]
  );

  const play = useCallback(
    async (text: string) => {
      const cleanText = text.trim();
      if (!cleanText) return false;

      if (status === "playing") {
        stop();
        return false;
      }

      setError(null);

      if (status === "preparing" && cachedTextRef.current === cleanText) {
        return false;
      }

      if (cachedTextRef.current !== cleanText || !urlRef.current) {
        await prepare(cleanText);
        return false;
      }

      const playRequestId = requestIdRef.current;
      const audio = new Audio(urlRef.current);
      audioRef.current = audio;

      audio.onended = () => {
        if (requestIdRef.current !== playRequestId || cachedTextRef.current !== cleanText) return;
        audioRef.current = null;
        setError(null);
        setStatus("ready");
      };
      audio.onerror = () => {
        if (requestIdRef.current !== playRequestId || cachedTextRef.current !== cleanText) return;
        audioRef.current = null;
        setError(USER_TTS_ERROR);
        setStatus("error");
      };

      try {
        await audio.play();
        if (requestIdRef.current !== playRequestId || cachedTextRef.current !== cleanText) return false;
        setError(null);
        setStatus("playing");
        return true;
      } catch (playError) {
        if ((playError as Error).name === "AbortError") return false;
        if (requestIdRef.current !== playRequestId || cachedTextRef.current !== cleanText) return false;
        setError(USER_TTS_ERROR);
        setStatus("error");
        return false;
      }
      return false;
    },
    [prepare, status, stop]
  );

  useEffect(() => {
    return () => {
      try {
        abortRef.current?.abort();
      } catch {}
      stopPlayback();
      revokeCachedUrl();
    };
  }, [revokeCachedUrl, stopPlayback]);

  return { status, error, preparedText, prepare, play, stop, clear };
}
