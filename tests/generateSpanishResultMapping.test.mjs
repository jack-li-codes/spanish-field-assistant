import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/ai/generateSpanishResultMapping.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});

const mappingModule = new Module(sourcePath);
mappingModule.filename = sourcePath;
mappingModule.paths = Module._nodeModulePaths(rootDir);
mappingModule._compile(outputText, sourcePath);

const { mapGenerateSpanishToUserIntent } = mappingModule.exports;

function map(sourceText, spanish = "WRONG") {
  return mapGenerateSpanishToUserIntent({
    sourceText,
    result: {
      spanish,
      chineseBackTranslation: "原返回",
      englishTranslation: "Original return",
      importantDetails: [],
    },
  });
}

test("speak mode maps 谢谢 to the user's Spanish expression, not the other person's reply", () => {
  const result = map("谢谢", "De nada.");

  assert.equal(result.spanish, "Gracias.");
  assert.equal(result.chineseBackTranslation, "谢谢。");
});

test("speak mode maps 不客气 to De nada", () => {
  const result = map("不客气", "Gracias.");

  assert.equal(result.spanish, "De nada.");
  assert.equal(result.chineseBackTranslation, "不客气。");
});

test("speak mode maps 请给我一杯水 to a direct user request", () => {
  const result = map("请给我一杯水");

  assert.equal(result.spanish, "Por favor, deme un vaso de agua.");
  assert.equal(result.chineseBackTranslation, "请给我一杯水。");
});
