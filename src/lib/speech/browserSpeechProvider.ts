"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LanguageCode, SpeechStatus } from "@/lib/types/conversation";
import type { SpeechInputProvider } from "@/lib/speech/types";

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type BrowserSpeechRecognitionEvent = Event & {
  resultIndex: number;
  results: SpeechRecognitionResultList;
};

declare global {
  interface Window {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  }
}

export function useBrowserSpeechProvider(language: LanguageCode): SpeechInputProvider {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const shouldRestartRef = useRef(false);
  const userStoppedRef = useRef(false);
  const userCanceledRef = useRef(false);
  const [partialText, setPartialText] = useState("");
  const [finalText, setFinalText] = useState("");
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const isSupported =
    typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const reset = useCallback(() => {
    setPartialText("");
    setFinalText("");
    setError(null);
    setStatus("idle");
  }, []);

  const stop = useCallback(() => {
    shouldRestartRef.current = false;
    userStoppedRef.current = true;
    userCanceledRef.current = false;
    setStatus((current) => (current === "listening" ? "processing" : current));
    try {
      recognitionRef.current?.stop();
    } catch {
      setStatus("ready");
    }
  }, []);

  const cancel = useCallback(() => {
    shouldRestartRef.current = false;
    userStoppedRef.current = false;
    userCanceledRef.current = true;
    try {
      recognitionRef.current?.abort();
    } catch {}
    setPartialText("");
    setStatus("idle");
  }, []);

  const start = useCallback(() => {
    setError(null);
    userStoppedRef.current = false;
    userCanceledRef.current = false;

    if (!isSupported) {
      setError("这个浏览器不支持语音识别，请改用文字输入。");
      setStatus("error");
      return;
    }

    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return;

    try {
      recognitionRef.current?.abort();
    } catch {}

    setStatus("requesting-permission");
    shouldRestartRef.current = false;
    const recognition = new Recognition();
    recognition.lang = language;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setStatus("listening");
      setPartialText("");
    };

    recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
      let interim = "";
      let committed = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript?.trim() || "";
        if (result.isFinal) committed = `${committed} ${transcript}`.trim();
        else interim = `${interim} ${transcript}`.trim();
      }

      if (interim) setPartialText(interim);
      if (committed) {
        setFinalText((current) => `${current} ${committed}`.trim());
        setPartialText("");
      }
    };

    recognition.onerror = (event) => {
      const code = event.error || "unknown";
      if (code === "aborted" && (userStoppedRef.current || userCanceledRef.current)) {
        setStatus(userCanceledRef.current ? "idle" : "ready");
        setError(null);
        return;
      }
      const message =
        code === "not-allowed"
          ? "请允许麦克风权限后重试。你仍然可以打字输入。"
          : code === "no-speech"
            ? "没有听到清晰语音，请重试或改用文字输入。"
            : `语音识别失败：${code}`;
      setError(message);
      setStatus("error");
    };

    recognition.onend = () => {
      setStatus((current) => (current === "error" ? "error" : "ready"));
      userStoppedRef.current = false;
      userCanceledRef.current = false;
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      setError("语音识别启动失败，请重试或改用文字输入。");
      setStatus("error");
    }
  }, [isSupported, language]);

  useEffect(() => {
    return () => {
      shouldRestartRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {}
    };
  }, []);

  return {
    language,
    partialText,
    finalText,
    status,
    error,
    start,
    stop,
    cancel,
    reset,
    isSupported,
  };
}
