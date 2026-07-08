"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TtsPlaybackResult, TtsProvider, TtsStatus } from "@/lib/tts/types";
import { shouldAcceptPlaybackEvent } from "@/lib/tts/playbackLifecycle";

const USER_TTS_ERROR = "暂时无法播放语音，你仍可以把文字给对方看。";
const PLAYBACK_START_TIMEOUT_MS = 4_000;

export function useElevenLabsTts(): TtsProvider {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const cachedTextRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const playbackStartedRef = useRef(false);
  const cancelPlaybackRef = useRef<(() => void) | null>(null);
  const [status, setStatus] = useState<TtsStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [preparedText, setPreparedText] = useState<string | null>(null);

  const isLatest = useCallback((requestId: number, text: string) => {
    return requestIdRef.current === requestId && cachedTextRef.current === text;
  }, []);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    cancelPlaybackRef.current?.();
    cancelPlaybackRef.current = null;
    audioRef.current = null;

    if (audio) {
      playbackStartedRef.current = false;
      audio.onplaying = null;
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
    requestIdRef.current += 1;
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
    async (text: string): Promise<TtsPlaybackResult> => {
      const cleanText = text.trim();
      if (!cleanText) return { status: "failed", started: false, error: USER_TTS_ERROR };

      if (status === "playing") {
        stop();
        return { status: "canceled", started: playbackStartedRef.current };
      }

      setError(null);

      if (status === "preparing" && cachedTextRef.current === cleanText) {
        return { status: "failed", started: false, error: USER_TTS_ERROR };
      }

      if (cachedTextRef.current !== cleanText || !urlRef.current) {
        await prepare(cleanText);
        if (cachedTextRef.current !== cleanText || !urlRef.current) {
          return { status: "failed", started: false, error: USER_TTS_ERROR };
        }
      }

      const playRequestId = requestIdRef.current;
      const audio = new Audio(urlRef.current);
      audioRef.current = audio;
      playbackStartedRef.current = false;

      const playbackResult = await new Promise<TtsPlaybackResult>((resolve) => {
        let settled = false;
        let started = false;
        let startTimer: number | null = window.setTimeout(() => {
          startTimer = null;
          if (started || settled) return;
          finish({ status: "failed", started: false, error: USER_TTS_ERROR });
        }, PLAYBACK_START_TIMEOUT_MS);

        function isCurrentPlayback() {
          return shouldAcceptPlaybackEvent(requestIdRef.current, playRequestId) && cachedTextRef.current === cleanText && audioRef.current === audio;
        }

        function clearStartTimer() {
          if (!startTimer) return;
          window.clearTimeout(startTimer);
          startTimer = null;
        }

        function finish(result: TtsPlaybackResult) {
          if (settled) return;
          settled = true;
          clearStartTimer();
          cancelPlaybackRef.current = null;
          audio.onplaying = null;
          audio.onended = null;
          audio.onerror = null;
          if (result.status !== "ended") {
            try {
              audio.pause();
              audio.currentTime = 0;
              audio.src = "";
            } catch {}
          }

          if (!isCurrentPlayback()) {
            resolve({ status: "canceled", started });
            return;
          }

          audioRef.current = null;
          playbackStartedRef.current = false;

          if (result.status === "ended") {
            setError(null);
            setStatus("ready");
          } else if (result.status === "failed") {
            setError(result.error);
            setStatus("error");
          } else {
            setStatus(urlRef.current ? "ready" : "idle");
          }

          resolve(result);
        }

        cancelPlaybackRef.current = () => {
          finish({ status: "canceled", started });
        };

        audio.onplaying = () => {
          if (!isCurrentPlayback()) {
            finish({ status: "canceled", started });
            return;
          }
          started = true;
          playbackStartedRef.current = true;
          clearStartTimer();
          setError(null);
          setStatus("playing");
        };

        audio.onended = () => {
          finish(started ? { status: "ended", started: true } : { status: "failed", started: false, error: USER_TTS_ERROR });
        };

        audio.onerror = () => {
          finish({ status: "failed", started, error: USER_TTS_ERROR });
        };

        audio.play().catch((playError) => {
          const errorName = playError instanceof Error ? playError.name : "unknown";
          finish(errorName === "AbortError" ? { status: "canceled", started } : { status: "failed", started, error: USER_TTS_ERROR });
        });
      });

      return playbackResult;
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
