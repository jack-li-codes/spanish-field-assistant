import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/conversation/modeLifecycle.ts");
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

const { getInitialConversationMode } = lifecycleModule.exports;

test("initialMode selects the initial tab without implying recording start", () => {
  assert.equal(
    getInitialConversationMode({
      initialMode: "speak",
      savedMode: "listen",
      hasStarted: false,
    }),
    "speak"
  );

  assert.equal(
    getInitialConversationMode({
      initialMode: "listen",
      savedMode: "speak",
      hasStarted: false,
    }),
    "listen"
  );
});

test("without initialMode, new conversations remain unselected and saved conversations restore their mode", () => {
  assert.equal(
    getInitialConversationMode({
      savedMode: "listen",
      hasStarted: false,
    }),
    null
  );

  assert.equal(
    getInitialConversationMode({
      savedMode: "speak",
      hasStarted: true,
    }),
    "speak"
  );
});
