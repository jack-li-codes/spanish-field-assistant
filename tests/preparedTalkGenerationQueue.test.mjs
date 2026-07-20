import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/preparedTalkGenerationQueue.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});

const queueModule = new Module(sourcePath);
queueModule.filename = sourcePath;
queueModule.paths = Module._nodeModulePaths(rootDir);
queueModule._compile(outputText, sourcePath);

const { generatePreparedTalkItems, shouldGeneratePreparedTalkItem } = queueModule.exports;

function item(id, sourceText, spanishText = "", status = spanishText ? "ready" : "idle", englishText = "") {
  return {
    id,
    title: id,
    sourceText,
    spanishText,
    englishText: englishText || undefined,
    status: "pending",
    generationStatus: status,
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 1,
  };
}

function plan(items) {
  return {
    id: "plan-1",
    scenarioId: "camp",
    title: "沟通清单",
    categories: [{ id: "cat-1", title: "报到", isCollapsed: false, isLocked: false, sortOrder: 0, items }],
    createdAt: 1,
    updatedAt: 1,
  };
}

test("prepared talk generation targets items missing Spanish or English", () => {
  assert.equal(shouldGeneratePreparedTalkItem(item("a", "中文"), "missing"), true);
  assert.equal(shouldGeneratePreparedTalkItem(item("b", "中文", "Hola"), "missing"), true);
  assert.equal(shouldGeneratePreparedTalkItem(item("c", "中文", "", "idle", "Hello"), "missing"), true);
  assert.equal(shouldGeneratePreparedTalkItem(item("d", "中文", "Hola", "ready", "Hello"), "missing"), false);
});

test("prepared talk generation fills missing English without replacing existing Spanish", async () => {
  const called = [];
  const result = await generatePreparedTalkItems({
    plan: plan([item("a", "甲"), item("b", "乙", "Ya existe")]),
    generator: async ({ sourceText }) => {
      called.push(sourceText);
      return { spanish: `ES ${sourceText}`, chineseBackTranslation: sourceText, englishTranslation: "EN", importantDetails: [] };
    },
  });

  assert.deepEqual(called, ["甲", "乙"]);
  assert.equal(result.plan.categories[0].items[1].spanishText, "Ya existe");
  assert.equal(result.plan.categories[0].items[1].englishText, "EN");
});

test("prepared talk generation fills missing Spanish without replacing existing English", async () => {
  const result = await generatePreparedTalkItems({
    plan: plan([item("a", "甲", "", "idle", "Existing English")]),
    generator: async ({ sourceText }) => {
      return { spanish: `ES ${sourceText}`, chineseBackTranslation: sourceText, englishTranslation: "Generated English", importantDetails: [] };
    },
  });

  assert.equal(result.plan.categories[0].items[0].spanishText, "ES 甲");
  assert.equal(result.plan.categories[0].items[0].englishText, "Existing English");
});

test("prepared talk generation failure does not stop other items", async () => {
  const result = await generatePreparedTalkItems({
    plan: plan([item("a", "甲"), item("b", "乙")]),
    maxConcurrency: 1,
    generator: async ({ sourceText }) => {
      if (sourceText === "甲") throw new Error("network down");
      return { spanish: "ES 乙", chineseBackTranslation: "乙", englishTranslation: "EN", importantDetails: [] };
    },
  });

  assert.equal(result.summary.successCount, 1);
  assert.equal(result.summary.failureCount, 1);
  assert.equal(result.plan.categories[0].items[0].generationStatus, "error");
  assert.equal(result.plan.categories[0].items[1].generationStatus, "ready");
});

test("prepared talk generation saves failure state and error message", async () => {
  const result = await generatePreparedTalkItems({
    plan: plan([item("a", "甲")]),
    generator: async () => {
      throw new Error("bad signal");
    },
  });

  assert.equal(result.plan.categories[0].items[0].generationStatus, "error");
  assert.equal(result.plan.categories[0].items[0].generationError, "bad signal");
});

test("prepared talk retry failed items ignores ready items", async () => {
  const result = await generatePreparedTalkItems({
    plan: plan([item("a", "甲", "", "error"), item("b", "乙", "Listo", "ready", "Ready")]),
    target: "failed",
    generator: async ({ sourceText }) => ({ spanish: `ES ${sourceText}`, chineseBackTranslation: sourceText, englishTranslation: "EN", importantDetails: [] }),
  });

  assert.equal(result.summary.attempted, 1);
  assert.equal(result.plan.categories[0].items[0].spanishText, "ES 甲");
  assert.equal(result.plan.categories[0].items[1].spanishText, "Listo");
});

test("prepared talk generation concurrency never exceeds configured limit", async () => {
  const result = await generatePreparedTalkItems({
    plan: plan([item("a", "甲"), item("b", "乙"), item("c", "丙"), item("d", "丁")]),
    maxConcurrency: 2,
    generator: async ({ sourceText }) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { spanish: `ES ${sourceText}`, chineseBackTranslation: sourceText, englishTranslation: "EN", importantDetails: [] };
    },
  });

  assert.equal(result.maxObservedConcurrency <= 2, true);
  assert.equal(result.summary.successCount, 4);
});
