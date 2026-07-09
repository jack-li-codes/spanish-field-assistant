import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/speech/browserSpeechLifecycle.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});

const lifecycleModule = new Module(sourcePath);
lifecycleModule.filename = sourcePath;
lifecycleModule.paths = Module._nodeModulePaths(rootDir);
lifecycleModule._compile(outputText, sourcePath);

const {
  appendCommittedTranscript,
  appendFinalTextBuffer,
  collectSpeechResultText,
  consumeFinalTextBuffer,
  getDisposedRecognitionSessionId,
  getNextListenSessionKey,
  getSpeechNoResultRetryState,
  getSpeechStartFailureState,
  getSpeechStartTimeoutState,
  isFatalSpeechErrorForSession,
  isSpeechStartBusy,
  isRetryableStartedWithoutResultError,
  shouldAcceptRecognitionCallback,
  shouldAcceptRecognitionEvent,
  shouldAutoRestartRecognition,
  shouldShowSpeechDebugPanel,
} = lifecycleModule.exports;

test("browser unexpected onend auto-restarts while the user session is active", () => {
  assert.deepEqual(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: true,
      userStopped: false,
      userCanceled: false,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }),
    { shouldRestart: true, reason: "restart" }
  );
});

test("user stop and cancel do not auto-restart", () => {
  assert.equal(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: false,
      userStopped: true,
      userCanceled: false,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }).reason,
    "user-stopped"
  );

  assert.equal(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: false,
      userStopped: false,
      userCanceled: true,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }).reason,
    "user-canceled"
  );
});

test("old recognition sessions cannot update the active session", () => {
  assert.equal(shouldAcceptRecognitionEvent(4, 3), false);
  assert.equal(
    shouldAcceptRecognitionCallback({
      activeSessionId: 4,
      eventSessionId: 4,
      recognitionMatches: false,
    }),
    false
  );
  assert.equal(
    shouldAcceptRecognitionCallback({
      activeSessionId: 4,
      eventSessionId: 3,
      recognitionMatches: true,
    }),
    false
  );
  assert.equal(
    shouldAcceptRecognitionCallback({
      activeSessionId: 4,
      eventSessionId: 4,
      recognitionMatches: true,
    }),
    true
  );
  assert.equal(
    shouldAutoRestartRecognition({
      isCurrentSession: false,
      shouldRestart: true,
      userStopped: false,
      userCanceled: false,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }).reason,
    "old-session"
  );
});

test("restart limit stops rapid restart loops", () => {
  assert.deepEqual(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: true,
      userStopped: false,
      userCanceled: false,
      hasFatalError: false,
      restartCount: 5,
      maxRestarts: 5,
    }),
    { shouldRestart: false, reason: "restart-limit" }
  );
});

test("user can manually start again after restart limit", () => {
  assert.equal(isSpeechStartBusy("error"), false);
  assert.deepEqual(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: true,
      userStopped: false,
      userCanceled: false,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }),
    { shouldRestart: true, reason: "restart" }
  );
});

test("busy speech states ignore duplicate start requests", () => {
  assert.equal(isSpeechStartBusy("requesting-permission"), true);
  assert.equal(isSpeechStartBusy("listening"), true);
  assert.equal(isSpeechStartBusy("processing"), true);
  assert.equal(isSpeechStartBusy("recovering"), true);
  assert.equal(isSpeechStartBusy("ready"), false);
});

test("committed transcripts append in order without replacing existing draft", () => {
  const first = appendCommittedTranscript("hola", "necesito ayuda");
  const second = appendCommittedTranscript(first, "con mi numero");

  assert.equal(first, "hola necesito ayuda");
  assert.equal(second, "hola necesito ayuda con mi numero");
});

test("cleared drafts reject late events from an older session", () => {
  const activeAfterClear = 8;
  const lateEventSession = 7;

  assert.equal(shouldAcceptRecognitionEvent(activeAfterClear, lateEventSession), false);
});

test("reset and dispose advance the session so the next start uses a fresh recognition", () => {
  const firstSession = 11;
  const disposedSession = getDisposedRecognitionSessionId(firstSession);
  const nextStartSession = getDisposedRecognitionSessionId(disposedSession);

  assert.equal(disposedSession, 12);
  assert.equal(nextStartSession, 13);
  assert.equal(
    shouldAcceptRecognitionCallback({
      activeSessionId: disposedSession,
      eventSessionId: firstSession,
      recognitionMatches: false,
    }),
    false
  );
});

test("listen reset increments the listen session key for a fresh remount", () => {
  assert.equal(getNextListenSessionKey(0), 1);
  assert.equal(getNextListenSessionKey(4), 5);
});

test("listen subtree remount state stays idle until a user start action", () => {
  const nextSessionKey = getNextListenSessionKey(2);

  assert.equal(nextSessionKey, 3);
  assert.equal(isSpeechStartBusy("idle"), false);
});

test("multiple final results in one onresult are collected in order", () => {
  const event = {
    resultIndex: 0,
    results: {
      0: { isFinal: true, 0: { transcript: " primera " } },
      1: { isFinal: true, 0: { transcript: "segunda" } },
      2: { isFinal: false, 0: { transcript: "tercera" } },
      length: 3,
    },
  };

  assert.deepEqual(collectSpeechResultText(event), {
    committed: "primera segunda",
    interim: "tercera",
  });
});

test("consumeFinalTextBuffer consumes once without dropping buffered finals", () => {
  const buffered = appendFinalTextBuffer(appendFinalTextBuffer("", "uno"), "dos");
  const firstConsume = consumeFinalTextBuffer(buffered);
  const secondConsume = consumeFinalTextBuffer(firstConsume.remaining);

  assert.equal(buffered, "uno dos");
  assert.deepEqual(firstConsume, { committed: "uno dos", remaining: "" });
  assert.deepEqual(secondConsume, { committed: "", remaining: "" });
});

test("unmount conditions prevent a pending auto-restart", () => {
  assert.deepEqual(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: false,
      userStopped: false,
      userCanceled: true,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }),
    { shouldRestart: false, reason: "user-canceled" }
  );
});

test("final text received after stop remains buffered for consumption", () => {
  const finalAfterStop = appendFinalTextBuffer("", "ultima frase");
  const consumed = consumeFinalTextBuffer(finalAfterStop);

  assert.equal(
    shouldAutoRestartRecognition({
      isCurrentSession: true,
      shouldRestart: false,
      userStopped: true,
      userCanceled: false,
      hasFatalError: false,
      restartCount: 0,
      maxRestarts: 5,
    }).reason,
    "user-stopped"
  );
  assert.deepEqual(consumed, { committed: "ultima frase", remaining: "" });
});

test("mobile InvalidStateError start failures are retryable", () => {
  assert.deepEqual(getSpeechStartFailureState("InvalidStateError"), {
    fatal: false,
    status: "idle",
    error: "语音识别没有启动，请再点一次开始说话。",
  });
  assert.equal(isSpeechStartBusy(getSpeechStartFailureState("InvalidStateError").status), false);
});

test("listen reset leaves speech lifecycle in a startable idle state", () => {
  assert.equal(isSpeechStartBusy("idle"), false);
});

test("speech debug panel appears only when debugSpeech=1 is present", () => {
  assert.equal(shouldShowSpeechDebugPanel("?scenario=free-talk&debugSpeech=1"), true);
  assert.equal(shouldShowSpeechDebugPanel("debugSpeech=1"), true);
  assert.equal(shouldShowSpeechDebugPanel("?scenario=free-talk"), false);
  assert.equal(shouldShowSpeechDebugPanel("?debugSpeech=0"), false);
});

test("start timeout returns to retryable idle instead of staying busy", () => {
  const timeoutState = getSpeechStartTimeoutState();

  assert.deepEqual(timeoutState, {
    status: "idle",
    error: "没有开始录音，请再点一次开始说话",
  });
  assert.equal(isSpeechStartBusy(timeoutState.status), false);
});

test("onstart without onresult then aborted is a retryable no-speech failure", () => {
  const retryState = getSpeechNoResultRetryState();

  assert.equal(isRetryableStartedWithoutResultError("aborted", true, false), true);
  assert.equal(isFatalSpeechErrorForSession("aborted", true, false), false);
  assert.deepEqual(retryState, {
    status: "idle",
    error: "这次没有识别到声音，请再点一次开始说话",
  });
  assert.equal(isSpeechStartBusy(retryState.status), false);
});

test("after onstart-without-result failure, the next tap can start a fresh recognition session", () => {
  const failedSession = 20;
  const disposedSession = getDisposedRecognitionSessionId(failedSession);
  const nextStartSession = getDisposedRecognitionSessionId(disposedSession);

  assert.equal(isRetryableStartedWithoutResultError("aborted", true, false), true);
  assert.equal(isSpeechStartBusy(getSpeechNoResultRetryState().status), false);
  assert.equal(nextStartSession, 22);
});

test("permission granted plus aborted does not map to microphone missing", () => {
  assert.equal(isRetryableStartedWithoutResultError("audio-capture", true, false), true);
  assert.equal(isFatalSpeechErrorForSession("audio-capture", true, false), false);
  assert.equal(isFatalSpeechErrorForSession("audio-capture", false, false), true);
});

test("interim result is accepted as transcript when no final result arrives", () => {
  const event = {
    resultIndex: 0,
    results: {
      0: { isFinal: false, 0: { transcript: " necesito ayuda " } },
      length: 1,
    },
  };

  assert.deepEqual(collectSpeechResultText(event), {
    committed: "",
    interim: "necesito ayuda",
  });
  assert.deepEqual(consumeFinalTextBuffer(appendFinalTextBuffer("", collectSpeechResultText(event).interim)), {
    committed: "necesito ayuda",
    remaining: "",
  });
});
