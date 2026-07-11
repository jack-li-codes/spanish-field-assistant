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

const diagnostics = loadTypescriptModule(path.join(rootDir, "src/lib/speech/transcriptionDiagnostics.ts"));
const lifecycle = loadTypescriptModule(path.join(rootDir, "src/lib/speech/mediaRecorderTranscriptionLifecycle.ts"), {
  "@/lib/speech/transcriptionDiagnostics": diagnostics,
});

const providerSource = fs.readFileSync(
  path.join(rootDir, "src/lib/speech/mediaRecorderTranscriptionProvider.ts"),
  "utf8"
);
const listenPanelSource = fs.readFileSync(path.join(rootDir, "src/components/conversation/ListenPanel.tsx"), "utf8");
const recordButtonSource = fs.readFileSync(path.join(rootDir, "src/components/audio/RecordButton.tsx"), "utf8");

test("starting, recording, and transcribing states cannot start another recorder session", () => {
  assert.equal(lifecycle.canStartMediaRecorderSession({ recorderState: "none", status: "idle" }), true);
  assert.equal(lifecycle.canStartMediaRecorderSession({ recorderState: "none", status: "starting" }), false);
  assert.equal(lifecycle.canStartMediaRecorderSession({ recorderState: "recording", status: "recording" }), false);
  assert.equal(lifecycle.canStartMediaRecorderSession({ recorderState: "none", status: "transcribing" }), false);
});

test("mobile retry reset clears the round without starting a new recording", () => {
  const resetStart = listenPanelSource.indexOf("const resetListenRound = useCallback");
  const resetEnd = listenPanelSource.indexOf("const startListenRound = useCallback");
  const resetBody = listenPanelSource.slice(resetStart, resetEnd);

  assert.match(resetBody, /mobileSpeech\.reset\(\)/);
  assert.doesNotMatch(resetBody, /mobileSpeech\.startRecording\(\)/);
});

test("record button exposes separate mobile starting, recording, and transcribing states", () => {
  assert.match(recordButtonSource, /type RecordButtonState = "idle" \| "starting" \| "recording" \| "transcribing"/);
  assert.match(recordButtonSource, /正在打开麦克风…/);
  assert.match(recordButtonSource, /正在转写…/);
  assert.match(recordButtonSource, /disabled=\{props\.disabled \|\| isBusy\}/);
});

test("transcribing state cannot be stopped through the media recorder provider", () => {
  const stopStart = providerSource.indexOf("const stopRecording = useCallback");
  const stopEnd = providerSource.indexOf("useEffect", stopStart);
  const stopBody = providerSource.slice(stopStart, stopEnd);

  assert.match(stopBody, /recorderRef\.current\?\.state === "recording"/);
  assert.doesNotMatch(stopBody, /setRecorderStatus\("idle"\)/);
  assert.doesNotMatch(stopBody, /stopStream\(\)/);
});

test("reset cancels transcription requests and invalidates stale results", () => {
  const resetStart = providerSource.indexOf("const reset = useCallback");
  const resetEnd = providerSource.indexOf("const consumeTranscript = useCallback");
  const resetBody = providerSource.slice(resetStart, resetEnd);

  assert.match(resetBody, /sessionIdRef\.current \+= 1/);
  assert.match(resetBody, /cancelTranscriptionRequest\(\)/);
  assert.match(providerSource, /if \(sessionIdRef\.current !== sessionId\) return/g);
});

test("transcription requests use abortable 25 second timeout with a user-facing timeout message", () => {
  assert.match(providerSource, /const TRANSCRIPTION_TIMEOUT_MS = 25_000/);
  assert.match(providerSource, /const TRANSCRIPTION_TIMEOUT_MESSAGE = "转写超时，请检查网络后重试。"/);
  assert.match(providerSource, /new AbortController\(\)/);
  assert.match(providerSource, /signal: abortController\.signal/);
  assert.match(providerSource, /abortController\.abort\(\)/);
});

test("short recordings stay idle and do not call the transcription endpoint", () => {
  const shortStart = providerSource.indexOf("recordingDuration < MIN_RECORDING_DURATION_MS");
  const shortEnd = providerSource.indexOf("if (!blob.size)", shortStart);
  const shortBody = providerSource.slice(shortStart, shortEnd);

  assert.match(providerSource, /const MIN_RECORDING_DURATION_MS = 500/);
  assert.match(providerSource, /const TOO_SHORT_RECORDING_MESSAGE = "录音时间太短，请再说一次。"/);
  assert.match(shortBody, /TOO_SHORT_RECORDING_MESSAGE/);
  assert.doesNotMatch(shortBody, /transcribeBlob/);
});

test("normal stop releases microphone tracks before uploading transcription", () => {
  const stopHandlerStart = providerSource.indexOf("recorder.onstop = () =>");
  const releaseIndex = providerSource.indexOf("stopStream(stream);", stopHandlerStart);
  const transcribeIndex = providerSource.indexOf("void transcribeBlob(blob, sessionId);", stopHandlerStart);

  assert.ok(releaseIndex > stopHandlerStart);
  assert.ok(transcribeIndex > releaseIndex);
  assert.match(providerSource, /target\?\.getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/);
});

test("recorder starts with a small timeslice for mobile Safari chunk stability", () => {
  assert.match(providerSource, /const RECORDING_TIMESLICE_MS = 250/);
  assert.match(providerSource, /recorder\.start\(RECORDING_TIMESLICE_MS\)/);
});

test("mobile reset leaves the listen UI in idle waiting-for-start state", () => {
  assert.match(listenPanelSource, /const mobileRecordButtonState =/);
  assert.match(listenPanelSource, /: "idle"/);
});
