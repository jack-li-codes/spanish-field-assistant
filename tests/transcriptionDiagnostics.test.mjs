import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadTypescriptModule(sourcePath, stubs = {}) {
  const source = fs.readFileSync(sourcePath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const loadedModule = new Module(sourcePath);
  loadedModule.filename = sourcePath;
  loadedModule.paths = Module._nodeModulePaths(rootDir);
  const originalLoad = Module._load;
  Module._load = (request, parent, isMain) => {
    if (Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
    return originalLoad(request, parent, isMain);
  };
  try {
    loadedModule._compile(outputText, sourcePath);
  } finally {
    Module._load = originalLoad;
  }
  return loadedModule.exports;
}

const diagnosticsPath = path.join(rootDir, "src/lib/speech/transcriptionDiagnostics.ts");
const diagnostics = loadTypescriptModule(diagnosticsPath);
const lifecycle = loadTypescriptModule(path.join(rootDir, "src/lib/speech/mediaRecorderTranscriptionLifecycle.ts"), {
  "@/lib/speech/transcriptionDiagnostics": diagnostics,
});

test("missing key response uses a structured transcription error payload", () => {
  assert.deepEqual(diagnostics.createTranscriptionErrorPayload("MISSING_OPENAI_API_KEY"), {
    error: {
      code: "MISSING_OPENAI_API_KEY",
      message: "语音转写暂时不可用，请手动输入。",
    },
  });
});

test("empty audio response uses a structured retryable error payload", () => {
  assert.deepEqual(diagnostics.createTranscriptionErrorPayload("EMPTY_AUDIO"), {
    error: {
      code: "EMPTY_AUDIO",
      message: "没有录到声音，请再试一次。",
    },
  });
});

test("OpenAI transcription failure response has a distinct error code", () => {
  assert.deepEqual(diagnostics.createTranscriptionErrorPayload("OPENAI_TRANSCRIPTION_FAILED"), {
    error: {
      code: "OPENAI_TRANSCRIPTION_FAILED",
      message: "转写失败，请再试一次，也可以手动输入。",
    },
  });
});

test("supported audio uploads are accepted and unsupported formats are rejected", () => {
  assert.equal(diagnostics.isSupportedAudioUpload({ type: "audio/webm;codecs=opus", name: "speech.webm" }), true);
  assert.equal(diagnostics.isSupportedAudioUpload({ type: "", name: "speech.m4a" }), true);
  assert.equal(diagnostics.isSupportedAudioUpload({ type: "video/mp4", name: "speech.mov" }), false);
});

test("client maps transcription error codes to actionable user messages", () => {
  assert.equal(diagnostics.getTranscriptionUserMessage("UPLOAD_FAILED"), "上传录音失败，请再试一次。");
  assert.equal(
    diagnostics.getTranscriptionUserMessage("OPENAI_TRANSCRIPTION_FAILED"),
    "转写失败，请再试一次，也可以手动输入。"
  );
  assert.equal(diagnostics.getTranscriptionUserMessage("UNKNOWN_TRANSCRIPTION_ERROR"), "这次没有转写成功，请再试一次。");
});

test("failed recorder transcription returns to idle and allows a fresh retry", () => {
  const failureState = lifecycle.getMediaRecorderFailureState("OPENAI_TRANSCRIPTION_FAILED");

  assert.deepEqual(failureState, {
    status: "idle",
    message: "转写失败，请再试一次，也可以手动输入。",
  });
  assert.equal(lifecycle.canStartMediaRecorderSession({ recorderState: "none", status: failureState.status }), true);
});

test("mobile transcription success writes the raw Spanish transcript into the visible opponent draft", () => {
  assert.deepEqual(
    lifecycle.getMobileTranscriptTextareaUpdate({
      currentDraft: "",
      transcript: " ¿Qué te gustaría ordenar? ",
      now: 1234,
      debugSpeechEnabled: false,
    }),
    {
      nextDraft: "¿Qué te gustaría ordenar?",
      shouldInterpret: true,
      debug: {
        lastMobileTranscriptionText: "¿Qué te gustaría ordenar?",
        transcriptionTextWasWrittenToTextarea: true,
        textareaSetterCalledAt: 1234,
      },
    }
  );
});

test("debugSpeech only controls debug rendering, not mobile transcript textarea updates", () => {
  const withoutDebug = lifecycle.getMobileTranscriptTextareaUpdate({
    currentDraft: "",
    transcript: "Quiero pagar con tarjeta.",
    now: 5000,
    debugSpeechEnabled: false,
  });
  const withDebug = lifecycle.getMobileTranscriptTextareaUpdate({
    currentDraft: "",
    transcript: "Quiero pagar con tarjeta.",
    now: 5000,
    debugSpeechEnabled: true,
  });

  assert.deepEqual(withoutDebug, withDebug);
  assert.equal(withoutDebug.nextDraft, "Quiero pagar con tarjeta.");
  assert.equal(withoutDebug.debug.transcriptionTextWasWrittenToTextarea, true);
});

test("mobile transcription success exposes normal transcript fallback text when debugSpeech is false", () => {
  const fallbackText = lifecycle.getMobileTranscriptFallbackText("  ¿Cuánto cuesta esto?  ");
  const update = lifecycle.getMobileTranscriptTextareaUpdate({
    currentDraft: "",
    transcript: fallbackText,
    now: 6000,
    debugSpeechEnabled: false,
  });

  assert.equal(fallbackText, "¿Cuánto cuesta esto?");
  assert.equal(update.debug.lastMobileTranscriptionText, "¿Cuánto cuesta esto?");
});

test("mobile transcription success still triggers the existing interpret flow", () => {
  const next = lifecycle.getMobileTranscriptTextareaUpdate({
    currentDraft: "old text",
    transcript: "Necesito ayuda con mi reservación.",
    now: 2000,
  });

  assert.equal(next.nextDraft, "Necesito ayuda con mi reservación.");
  assert.equal(next.shouldInterpret, true);
  assert.equal(next.debug.textareaSetterCalledAt, 2000);
});

test("manual editing remains a normal opponent draft update after mobile transcription", () => {
  const transcribed = lifecycle.getMobileTranscriptTextareaUpdate({
    currentDraft: "",
    transcript: "Que te gustaria ordenar",
    now: 3000,
  });
  const manuallyEditedDraft = "¿Qué te gustaría ordenar?";

  assert.equal(transcribed.nextDraft, "Que te gustaria ordenar");
  assert.equal(manuallyEditedDraft, "¿Qué te gustaría ordenar?");
});

test("empty or failed mobile transcription does not overwrite existing useful opponent text", () => {
  assert.deepEqual(
    lifecycle.getMobileTranscriptTextareaUpdate({
      currentDraft: "Texto útil existente",
      transcript: "   ",
      now: 4000,
    }),
    {
      nextDraft: "Texto útil existente",
      shouldInterpret: false,
      debug: {
        lastMobileTranscriptionText: "",
        transcriptionTextWasWrittenToTextarea: false,
        textareaSetterCalledAt: null,
      },
    }
  );
});
