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
  createDisplayOverlayState,
  getModeAfterDisplayClose,
  getModeAfterDraftCommit,
} = lifecycleModule.exports;

test("showing text to the other person preserves the current mode", () => {
  assert.equal(getModeAfterDraftCommit("speak", "shown"), "speak");
  assert.equal(getModeAfterDraftCommit("listen", "shown"), "listen");
});

test("display overlay close restores the mode that opened it", () => {
  const fromSpeak = createDisplayOverlayState("Necesito ayuda.", "speak");
  const fromListen = createDisplayOverlayState("Necesito ayuda.", "listen");

  assert.equal(getModeAfterDisplayClose(fromSpeak, "listen"), "speak");
  assert.equal(getModeAfterDisplayClose(fromListen, "speak"), "listen");
});

test("played and confirmed replies still move from speak to listen", () => {
  assert.equal(getModeAfterDraftCommit("speak", "played"), "listen");
  assert.equal(getModeAfterDraftCommit("speak", "confirmed"), "listen");
  assert.equal(getModeAfterDraftCommit("listen", "played"), "listen");
});
