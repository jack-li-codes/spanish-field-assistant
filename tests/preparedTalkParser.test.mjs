import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/preparedTalkParser.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});

const parserModule = new Module(sourcePath);
parserModule.filename = sourcePath;
parserModule.paths = Module._nodeModulePaths(rootDir);
parserModule._compile(outputText, sourcePath);

const { getPreparedTalkImportStats, getPreparedTalkProgress, parsePreparedTalkText, resetPreparedTalkPlanProgress, setPreparedTalkItemStatus } = parserModule.exports;

test("prepared talk parser recognizes Chinese category headings", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "一、到达后先报到\n1. 说明身份\n你好，我们是 James 的家人。" });

  assert.equal(plan.categories.length, 1);
  assert.equal(plan.categories[0].title, "到达后先报到");
});

test("prepared talk parser creates imported categories collapsed by default", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "一、报到\n1. 身份\n你好" });

  assert.equal(plan.displayLanguageOrder, "chinese-first");
  assert.equal(plan.categories[0].isCollapsed, true);
  assert.equal(plan.categories[0].items[0].isExpanded, false);
});

test("prepared talk parser recognizes numbered items", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "一、报到\n1. 说明身份\n你好\n2. 确认地点\n今天在这里吗？" });

  assert.equal(plan.categories[0].items.length, 2);
  assert.equal(plan.categories[0].items[1].title, "确认地点");
});

test("prepared talk parser recognizes Spanish and Chinese fields", () => {
  const plan = parsePreparedTalkText({
    scenarioId: "camp",
    now: 1,
    text: "1. 确认报到地点\nSpanish：\n¿Es aquí?\n中文：\n今天是在这里报到吗？\nEnglish:\nIs it here?",
  });
  const item = plan.categories[0].items[0];

  assert.equal(item.spanishText, "¿Es aquí?");
  assert.equal(item.sourceText, "今天是在这里报到吗？");
  assert.equal(item.englishText, "Is it here?");
});

test("prepared talk parser treats unlabeled body as sourceText", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. 说明身份\n你好，我们是 James Li 的家人。" });

  assert.equal(plan.categories[0].items[0].sourceText, "你好，我们是 James Li 的家人。");
  assert.equal(plan.categories[0].items[0].generationStatus, "idle");
});

test("prepared talk parser requires existing English and Spanish before marking ready", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. 地点\nSpanish:\n¿Es aquí?\n中文:\n是在这里吗？" });

  assert.equal(plan.categories[0].items[0].generationStatus, "idle");
  assert.equal(getPreparedTalkImportStats(plan.categories).readyCount, 0);
});

test("prepared talk parser marks existing English and Spanish as ready", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. 地点\nSpanish:\n¿Es aquí?\nEnglish:\nIs it here?\n中文:\n是在这里吗？" });

  assert.equal(plan.categories[0].items[0].generationStatus, "ready");
  assert.equal(getPreparedTalkImportStats(plan.categories).readyCount, 1);
});

test("prepared talk parser counts multiple categories and items", () => {
  const plan = parsePreparedTalkText({
    scenarioId: "camp",
    now: 1,
    text: "一、报到\n1. 身份\n你好\n2. 地点\n在这里吗\n二、离开\n1. 接送\n几点结束？",
  });
  const stats = getPreparedTalkImportStats(plan.categories);

  assert.equal(stats.categoryCount, 2);
  assert.equal(stats.itemCount, 3);
  assert.equal(stats.pendingGenerationCount, 3);
});

test("prepared talk parser safely handles empty text", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "   \n\n" });

  assert.equal(plan.categories.length, 0);
  assert.deepEqual(getPreparedTalkImportStats(plan.categories), { categoryCount: 0, itemCount: 0, readyCount: 0, pendingGenerationCount: 0 });
});

test("prepared talk progress counts done, skipped, and pending items", () => {
  const plan = parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. A\n甲\n2. B\n乙\n3. C\n丙" });
  const donePlan = setPreparedTalkItemStatus(plan, plan.categories[0].items[0].id, "done", 2);
  const skippedPlan = setPreparedTalkItemStatus(donePlan, donePlan.categories[0].items[1].id, "skipped", 3);

  assert.deepEqual(getPreparedTalkProgress(skippedPlan.categories), { total: 3, done: 1, skipped: 1, pending: 1 });
  assert.equal(resetPreparedTalkPlanProgress(skippedPlan).categories[0].items.every((item) => item.status === "pending"), true);
});
