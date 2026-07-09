import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/conversation/displayModeLifecycle.ts");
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
  canCommitDraftReply,
  createDisplayOverlayState,
  getModeAfterDisplayClose,
  getModeAfterDraftCommit,
  getMessageSourceForDraftCommit,
} = lifecycleModule.exports;

test("showing text to the other person commits once and preserves the current mode", () => {
  assert.equal(getModeAfterDraftCommit("speak", "shown"), "speak");
  assert.equal(getModeAfterDraftCommit("listen", "shown"), "listen");
  assert.equal(getMessageSourceForDraftCommit("shown"), "shown");
  assert.equal(canCommitDraftReply({ id: "reply-1", spanish: "Hola.", chinese: "你好。", english: "Hello.", updatedAt: 1 }), true);
});

test("display overlay close restores the mode that opened it", () => {
  const fromSpeak = createDisplayOverlayState("Necesito ayuda.", "speak");
  const fromListen = createDisplayOverlayState("Necesito ayuda.", "listen");

  assert.equal(getModeAfterDisplayClose(fromSpeak, "listen"), "speak");
  assert.equal(getModeAfterDisplayClose(fromListen, "speak"), "listen");
});

test("play-only commits once and preserves the current mode", () => {
  assert.equal(getModeAfterDraftCommit("speak", "played"), "speak");
  assert.equal(getModeAfterDraftCommit("listen", "played"), "listen");
  assert.equal(getMessageSourceForDraftCommit("played"), "played");
});

test("play-then-listen commits once and moves from speak to listen", () => {
  assert.equal(getModeAfterDraftCommit("speak", "played-then-listen"), "listen");
  assert.equal(getModeAfterDraftCommit("listen", "played-then-listen"), "listen");
  assert.equal(getMessageSourceForDraftCommit("played-then-listen"), "played");
});

test("confirmed replies still move from speak to listen", () => {
  assert.equal(getModeAfterDraftCommit("speak", "confirmed"), "listen");
  assert.equal(getModeAfterDraftCommit("listen", "confirmed"), "listen");
});

test("already committed generated replies cannot create duplicate history entries", () => {
  assert.equal(
    canCommitDraftReply({
      id: "reply-1",
      spanish: "Hola.",
      chinese: "你好。",
      english: "Hello.",
      updatedAt: 1,
      acceptedMessageId: "me-1",
    }),
    false
  );
});
