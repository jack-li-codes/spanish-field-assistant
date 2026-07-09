import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/speech/dictationText.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});

const dictationModule = new Module(sourcePath);
dictationModule.filename = sourcePath;
dictationModule.paths = Module._nodeModulePaths(rootDir);
dictationModule._compile(outputText, sourcePath);

const { applyVoiceDictationText, clearVoiceDictationText } = dictationModule.exports;

test("first voice edit result replaces the current Chinese intent", () => {
  assert.equal(
    applyVoiceDictationText({
      currentText: "旧的中文意图",
      committedText: "新的中文意图",
      hasAppliedVoiceText: false,
    }),
    "新的中文意图"
  );
});

test("later voice edit results append naturally", () => {
  assert.equal(
    applyVoiceDictationText({
      currentText: "新的中文意图",
      committedText: "再补充一句",
      hasAppliedVoiceText: true,
    }),
    "新的中文意图 再补充一句"
  );
});

test("clear suggestion empties the Chinese intent edit text", () => {
  assert.equal(clearVoiceDictationText(), "");
});

test("voice dictation can fill the edit text after clearing", () => {
  const cleared = clearVoiceDictationText();

  assert.equal(
    applyVoiceDictationText({
      currentText: cleared,
      committedText: "我要这样回答",
      hasAppliedVoiceText: false,
    }),
    "我要这样回答"
  );
});
