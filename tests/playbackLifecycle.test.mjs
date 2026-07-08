import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/tts/playbackLifecycle.ts");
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
  getPlaybackDecision,
  isGeneratedReplyCurrent,
  isPlaybackActiveForText,
  shouldAcceptPlaybackEvent,
} = lifecycleModule.exports;

test("clicking play does not immediately switch modes", () => {
  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "click",
      isCurrentSession: true,
      hasStarted: false,
      wasCanceled: false,
    }),
    { shouldSwitchToListen: false, canRetry: true }
  );
});

test("play-then-listen switches only after a started playback ends", () => {
  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "start",
      isCurrentSession: true,
      hasStarted: true,
      wasCanceled: false,
    }),
    { shouldSwitchToListen: false, canRetry: false }
  );

  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "end",
      isCurrentSession: true,
      hasStarted: true,
      wasCanceled: false,
    }),
    { shouldSwitchToListen: true, canRetry: true }
  );
});

test("play-only stays on the current mode after playback ends", () => {
  assert.equal(
    getPlaybackDecision({
      mode: "play-only",
      event: "end",
      isCurrentSession: true,
      hasStarted: true,
      wasCanceled: false,
    }).shouldSwitchToListen,
    false
  );
});

test("errors and end-before-start do not switch modes", () => {
  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "error",
      isCurrentSession: true,
      hasStarted: true,
      wasCanceled: false,
    }),
    { shouldSwitchToListen: false, canRetry: true }
  );

  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "end",
      isCurrentSession: true,
      hasStarted: false,
      wasCanceled: false,
    }),
    { shouldSwitchToListen: false, canRetry: true }
  );
});

test("canceled or stale playback sessions cannot switch modes", () => {
  assert.equal(shouldAcceptPlaybackEvent(3, 2), false);

  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "end",
      isCurrentSession: false,
      hasStarted: true,
      wasCanceled: false,
    }),
    { shouldSwitchToListen: false, canRetry: true }
  );

  assert.deepEqual(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "end",
      isCurrentSession: true,
      hasStarted: true,
      wasCanceled: true,
    }),
    { shouldSwitchToListen: false, canRetry: true }
  );
});

test("failed playback can be retried", () => {
  assert.equal(
    getPlaybackDecision({
      mode: "play-then-listen",
      event: "error",
      isCurrentSession: true,
      hasStarted: false,
      wasCanceled: false,
    }).canRetry,
    true
  );
});

test("generated replies remain current across mode changes when draft is unchanged", () => {
  assert.equal(isGeneratedReplyCurrent("我要换号码", "我要换号码"), true);
});

test("draft changes make old generated replies stale", () => {
  assert.equal(isGeneratedReplyCurrent("我要换号码", "我要换号码 今天"), false);
  assert.equal(isGeneratedReplyCurrent(undefined, "我要换号码"), false);
});

test("clearing the draft makes generated replies unavailable", () => {
  assert.equal(isGeneratedReplyCurrent("我要换号码", ""), false);
});

test("active playback state blocks duplicate playback for the same text", () => {
  assert.equal(isPlaybackActiveForText("playing", "hola", "hola"), true);
  assert.equal(isPlaybackActiveForText("preparing", "hola", "hola"), true);
  assert.equal(isPlaybackActiveForText("ready", "hola", "hola"), false);
  assert.equal(isPlaybackActiveForText("playing", "hola", "otra"), false);
});
