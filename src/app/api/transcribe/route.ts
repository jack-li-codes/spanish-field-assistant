import { NextResponse } from "next/server";

export const runtime = "nodejs";

const TRANSCRIPTION_UNAVAILABLE = "语音转写暂时不可用，请手动输入。";
const EMPTY_AUDIO_MESSAGE = "没有录到声音，请再试一次，也可以手动输入。";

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
      return NextResponse.json({ error: TRANSCRIPTION_UNAVAILABLE }, { status: 503 });
    }

    const body = await req.formData();
    const audio = body.get("audio");
    const language = String(body.get("language") || "es-MX");

    if (!(audio instanceof File) || audio.size === 0) {
      return NextResponse.json({ error: EMPTY_AUDIO_MESSAGE }, { status: 400 });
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
      return NextResponse.json({ error: TRANSCRIPTION_UNAVAILABLE }, { status: 502 });
    }

    const data = (await response.json()) as { text?: string };
    return NextResponse.json({ text: String(data.text || "").trim() });
  } catch {
    return NextResponse.json({ error: TRANSCRIPTION_UNAVAILABLE }, { status: 500 });
  }
}
