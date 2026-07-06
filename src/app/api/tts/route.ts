import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { text } = await req.json();
    const cleanText = String(text || "").trim();
    const apiKey = process.env.ELEVENLABS_API_KEY;
    const voiceId = process.env.ELEVENLABS_VOICE_ID || "kdmDKE6EkgrWrrykO9Qt";

    if (!cleanText) {
      return NextResponse.json({ error: "Missing text" }, { status: 400 });
    }

    if (!apiKey) {
      console.error("[TTS] ELEVENLABS_API_KEY is not configured");
      return NextResponse.json(
        { error: "missing_api_key", userMessage: "暂时无法播放语音，你仍可以把文字给对方看。" },
        { status: 500 }
      );
    }

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.42,
            similarity_boost: 0.55,
            style: 0,
            use_speaker_boost: true,
          },
        }),
        signal: AbortSignal.timeout(30000),
      }
    );

    if (!response.ok) {
      const details = await response.text();
      console.error("[TTS] ElevenLabs failed", {
        status: response.status,
        voiceId,
        details,
      });
      return NextResponse.json(
        {
          error: "elevenlabs_failed",
          userMessage: "暂时无法播放语音，你仍可以把文字给对方看。",
          status: response.status,
          details,
        },
        { status: 502 }
      );
    }

    if (response.body) {
      return new NextResponse(response.body, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
        },
      });
    }

    const audio = await response.arrayBuffer();
    return new NextResponse(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audio.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[TTS] Request failed", {
      message,
      name: error instanceof Error ? error.name : "Unknown",
      timeout: error instanceof Error && error.name === "TimeoutError",
      hasApiKey: Boolean(process.env.ELEVENLABS_API_KEY),
      hasVoiceId: Boolean(process.env.ELEVENLABS_VOICE_ID),
      voiceId: process.env.ELEVENLABS_VOICE_ID || "default-fallback",
    });
    return NextResponse.json(
      {
        error: "tts_internal_error",
        userMessage: "暂时无法播放语音，你仍可以把文字给对方看。",
      },
      { status: 500 }
    );
  }
}
