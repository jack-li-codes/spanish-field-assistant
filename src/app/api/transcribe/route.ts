import { NextResponse } from "next/server";
import { createTranscriptionErrorPayload, isSupportedAudioUpload } from "@/lib/speech/transcriptionDiagnostics";

export const runtime = "nodejs";

function getOpenAILanguage(language: string) {
  if (language.startsWith("es")) return "es";
  if (language.startsWith("zh")) return "zh";
  if (language.startsWith("en")) return "en";
  return undefined;
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(createTranscriptionErrorPayload("MISSING_OPENAI_API_KEY"), { status: 503 });
    }

    const body = await req.formData();
    const audio = body.get("audio");
    const language = String(body.get("language") || "es-MX");

    if (!(audio instanceof File)) {
      return NextResponse.json(createTranscriptionErrorPayload("NO_AUDIO_FILE"), { status: 400 });
    }

    if (audio.size === 0) {
      return NextResponse.json(createTranscriptionErrorPayload("EMPTY_AUDIO"), { status: 400 });
    }

    if (!isSupportedAudioUpload({ type: audio.type, name: audio.name })) {
      return NextResponse.json(createTranscriptionErrorPayload("UNSUPPORTED_AUDIO_FORMAT"), { status: 415 });
    }

    const upstreamBody = new FormData();
    upstreamBody.set("file", audio, audio.name || "speech.webm");
    upstreamBody.set("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
    upstreamBody.set("response_format", "json");
    const openaiLanguage = getOpenAILanguage(language);
    if (openaiLanguage) upstreamBody.set("language", openaiLanguage);

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: upstreamBody,
    });

    if (!response.ok) {
      return NextResponse.json(createTranscriptionErrorPayload("OPENAI_TRANSCRIPTION_FAILED"), { status: 502 });
    }

    const data = (await response.json()) as { text?: string };
    return NextResponse.json({ text: String(data.text || "").trim() });
  } catch {
    return NextResponse.json(createTranscriptionErrorPayload("UNKNOWN_TRANSCRIPTION_ERROR"), { status: 500 });
  }
}
