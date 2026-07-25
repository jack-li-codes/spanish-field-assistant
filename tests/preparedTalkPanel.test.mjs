import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const panelPath = path.join(rootDir, "src/components/prepared-talk/PreparedTalkPanel.tsx");
const clientPath = path.join(rootDir, "src/app/conversation/ConversationClient.tsx");
const historyPath = path.join(rootDir, "src/components/conversation/ConversationHistory.tsx");
const historyTestPath = path.join(rootDir, "tests/historyMessageReuse.test.mjs");
const panelSource = fs.readFileSync(panelPath, "utf8");
const clientSource = fs.readFileSync(clientPath, "utf8");
const historySource = fs.readFileSync(historyPath, "utf8");
const historyTestSource = fs.readFileSync(historyTestPath, "utf8");

function getFunctionBody(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `${name} should exist`);
  const braceStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = braceStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(braceStart + 1, index);
  }
  throw new Error(`Could not parse ${name}`);
}

test("prepared talk edit updates only the selected item", () => {
  const saveEditBody = getFunctionBody(panelSource, "saveEdit");

  assert.match(saveEditBody, /updateItem\(editing\.categoryId, editing\.itemId/);
  assert.match(saveEditBody, /englishText: draftEnglish\.trim\(\) \|\| undefined/);
  assert.match(saveEditBody, /generationStatus: draftEnglish\.trim\(\) && draftSpanish\.trim\(\) \? "ready" : "idle"/);
  assert.doesNotMatch(saveEditBody, /categories:\s*\[/);
  assert.doesNotMatch(saveEditBody, /messages:/);
});

test("prepared talk single regeneration only updates the current item", () => {
  const regenerateBody = getFunctionBody(panelSource, "regenerateItem");

  assert.match(regenerateBody, /generateSpanish\(\{ sourceText: item\.sourceText/);
  assert.match(regenerateBody, /updateItem\(categoryId, item\.id/);
  assert.match(regenerateBody, /englishText: next\.englishTranslation/);
  assert.doesNotMatch(regenerateBody, /generatePreparedTalkItems/);
});

test("prepared talk show uses item spanish text", () => {
  assert.match(panelSource, /onClick=\{\(\) => props\.onShowText\(item\.spanishText\)\}/);
  assert.match(panelSource, /disabled=\{!item\.spanishText\.trim\(\)\}/);
});

test("prepared talk show does not add conversation history", () => {
  const showBody = getFunctionBody(clientSource, "handleShowPreparedTalkText");

  assert.match(showBody, /setShowToOther\(createDisplayOverlayState\(text, activeAction\)\)/);
  assert.doesNotMatch(showBody, /addMessage|commitDraftReply|updateSession|setSession/);
});

test("prepared talk playback uses item spanish text", () => {
  assert.match(panelSource, /AudioPlayerButton text=\{item\.spanishText\}/);
  assert.match(panelSource, /label="播放"/);
});

test("prepared talk playback does not commit", () => {
  const audioStart = panelSource.indexOf("AudioPlayerButton text={item.spanishText}");
  const audioSnippet = panelSource.slice(audioStart, audioStart + 180);

  assert.doesNotMatch(audioSnippet, /onPlaybackEnd/);
});

test("prepared talk playback cannot switch modes", () => {
  const audioStart = panelSource.indexOf("AudioPlayerButton text={item.spanishText}");
  const audioSnippet = panelSource.slice(audioStart, audioStart + 220);

  assert.doesNotMatch(audioSnippet, /setActiveAction|activeMode|getModeAfterDraftCommit/);
});

test("prepared talk reuse loads item source text into the existing speak flow", () => {
  assert.match(panelSource, /onClick=\{\(\) => props\.onReuseText\(item\.sourceText\)\}/);
  assert.match(clientSource, /onReuseText=\{requestReuseText\}/);
});

test("prepared talk reuse does not immediately call generateSpanish", () => {
  const requestReuseBody = getFunctionBody(clientSource, "requestReuseText");
  const loadBody = getFunctionBody(clientSource, "loadTextIntoSpeakPanel");

  assert.doesNotMatch(requestReuseBody, /generateSpanish|fetch\(|onDraftReply/);
  assert.doesNotMatch(loadBody, /generateSpanish|fetch\(|onDraftReply/);
});

test("prepared talk reuse does not immediately add history", () => {
  const requestReuseBody = getFunctionBody(clientSource, "requestReuseText");
  const loadBody = getFunctionBody(clientSource, "loadTextIntoSpeakPanel");

  assert.doesNotMatch(requestReuseBody, /addMessage|commitDraftReply|messages:/);
  assert.doesNotMatch(loadBody, /addMessage|commitDraftReply|messages:/);
});

test("prepared talk completion toggles status without playback or display", () => {
  const completionStart = panelSource.indexOf('current.status === "done" ? "pending" : "done"');
  const completionSnippet = panelSource.slice(Math.max(0, completionStart - 220), completionStart + 220);

  assert.match(completionSnippet, /updateItem/);
  assert.doesNotMatch(completionSnippet, /onShowText|AudioPlayerButton|tts\.play/);
});

test("prepared talk category progress uses item statuses", () => {
  assert.match(panelSource, /getPreparedTalkProgress\(\[category\]\)/);
  assert.match(panelSource, /已完成 \{categoryProgress\.done\} \/ \{categoryProgress\.total\}/);
});

test("prepared talk total progress is shown in the panel summary", () => {
  assert.match(panelSource, /getPreparedTalkProgress\(plan\?\.categories \|\| \[\]\)/);
  assert.match(panelSource, /已完成 \$\{progress\.done\}/);
});

test("prepared talk panel top level renders collapsed by default with summary stats", () => {
  assert.match(panelSource, /const \[isOpen, setIsOpen\] = useState\(false\)/);
  assert.match(panelSource, /setIsOpen\(\(value\) => !value\)/);
  assert.match(panelSource, /\{isOpen \? "收起" : "展开"\}/);
  assert.match(panelSource, /const statsText = `\$\{plan\?\.categories\.length \|\| 0\} 类 · \$\{progress\.total\} 项 · 已完成 \$\{progress\.done\}`/);
});

test("prepared talk management and prepared sections start collapsed", () => {
  assert.match(panelSource, /const \[isManagementOpen, setIsManagementOpen\] = useState\(false\)/);
  assert.match(panelSource, /const \[isTalksOpen, setIsTalksOpen\] = useState\(false\)/);
  assert.match(panelSource, /准备与管理/);
  assert.match(panelSource, /已准备话术/);
});

test("prepared talk secondary sections toggle independently", () => {
  assert.match(panelSource, /setIsManagementOpen\(\(value\) => !value\)/);
  assert.match(panelSource, /setIsTalksOpen\(\(value\) => !value\)/);
  const managementStart = panelSource.indexOf("setIsManagementOpen((value) => !value)");
  const talksStart = panelSource.indexOf("setIsTalksOpen((value) => !value)");
  assert.notEqual(managementStart, talksStart);
});

test("prepared talk manual add starts collapsed", () => {
  assert.match(panelSource, /const \[isManualAddOpen, setIsManualAddOpen\] = useState\(false\)/);
  assert.match(panelSource, /setIsManualAddOpen\(\(value\) => !value\)/);
  assert.match(panelSource, /新增分类或话术/);
  const manualAddStart = panelSource.indexOf("手工新增");
  const manualAddSnippet = panelSource.slice(manualAddStart, manualAddStart + 2400);

  assert.match(manualAddSnippet, /\{isManualAddOpen \? \(/);
  assert.match(manualAddSnippet, /新类别名称/);
  assert.match(manualAddSnippet, /新增话术/);
});

test("prepared talk new categories and items are collapsed by default", () => {
  assert.match(panelSource, /isCollapsed: true/);
  assert.match(panelSource, /isExpanded: false/);
});

test("prepared talk category titles use rendered Chinese ordinals", () => {
  assert.match(panelSource, /function toChineseOrdinal\(value: number\)/);
  assert.match(panelSource, /\{toChineseOrdinal\(categoryIndex \+ 1\)\}、\{category\.title\}/);
  assert.match(panelSource, /if \(value < 20\) return `十\$\{digits\[value - 10\]\}`/);
});

test("prepared talk category headers have stronger visual hierarchy than items", () => {
  const categoryStart = panelSource.indexOf("{orderedCategories.map((category, categoryIndex)");
  const categorySnippet = panelSource.slice(categoryStart, categoryStart + 3600);

  assert.match(categorySnippet, /rounded-\[13px\] border border-stone-200 bg-stone-100/);
  assert.match(categorySnippet, /text-\[16px\] font-bold leading-5 text-stone-950/);
  assert.match(categorySnippet, /text-\[12px\] font-medium text-stone-500/);
  assert.match(categorySnippet, /ml-2 mt-3 space-y-2 border-l border-stone-200 pl-3/);
  assert.match(panelSource, /rounded-\[12px\] border border-stone-100 bg-stone-50/);
});

test("prepared talk display order is a per-plan segmented control", () => {
  const orderStart = panelSource.indexOf("显示顺序：");
  const orderSnippet = panelSource.slice(orderStart, orderStart + 1400);

  assert.match(panelSource, /const displayLanguageOrder = plan\?\.displayLanguageOrder \|\| "chinese-first"/);
  assert.match(orderSnippet, /中文优先/);
  assert.match(orderSnippet, /英文优先/);
  assert.match(orderSnippet, /updatePlan\(\(current\) => \(\{ \.\.\.current, displayLanguageOrder: "chinese-first", updatedAt: Date\.now\(\) \}\)\)/);
  assert.match(orderSnippet, /updatePlan\(\(current\) => \(\{ \.\.\.current, displayLanguageOrder: "english-first", updatedAt: Date\.now\(\) \}\)\)/);
  assert.match(orderSnippet, /displayLanguageOrder === "chinese-first" \? "bg-stone-950 text-white"/);
  assert.match(orderSnippet, /displayLanguageOrder === "english-first" \? "bg-stone-950 text-white"/);
});

test("prepared talk display order switch is read-only for generation and history", () => {
  const orderStart = panelSource.indexOf("显示顺序：");
  const orderSnippet = panelSource.slice(orderStart, orderStart + 1400);

  assert.doesNotMatch(orderSnippet, /generateSpanish|generatePreparedTalkItems|onShowText|AudioPlayerButton|onReuseText|messages:|addMessage|commitDraftReply/);
});

test("prepared talk Chinese-first cards render Chinese before English and Spanish last", () => {
  const blocksStart = panelSource.indexOf("const languageBlocks =");
  const blocksSnippet = panelSource.slice(blocksStart, blocksStart + 950);
  const chineseFirstBranch = blocksSnippet.slice(blocksSnippet.indexOf(": ["));

  assert.equal(chineseFirstBranch.indexOf('label: "中文"') < chineseFirstBranch.indexOf('label: "English"'), true);
  assert.match(panelSource, /const chineseDisplay = item\.sourceText\?\.trim\(\) \|\| item\.chineseText\?\.trim\(\) \|\| ""/);
  assert.match(panelSource, /const englishDisplay = item\.englishText\?\.trim\(\) \|\| "尚未生成"/);
  assert.match(panelSource, /languageBlocks\.map[\s\S]+西班牙语：/);
});

test("prepared talk English-first cards render English before Chinese and Spanish last", () => {
  const blocksStart = panelSource.indexOf("const languageBlocks =");
  const blocksSnippet = panelSource.slice(blocksStart, blocksStart + 550);

  assert.equal(blocksSnippet.indexOf('label: "English"') < blocksSnippet.indexOf('label: "中文"'), true);
  assert.match(panelSource, /languageBlocks\.map[\s\S]+西班牙语：/);
});

test("prepared talk display order does not rewrite category or item titles", () => {
  const orderStart = panelSource.indexOf("显示顺序：");
  const orderSnippet = panelSource.slice(orderStart, orderStart + 1400);

  assert.match(panelSource, /\{category\.title\}/);
  assert.match(panelSource, /\{item\.sortOrder \+ 1\}\. \{item\.title\}/);
  assert.doesNotMatch(orderSnippet, /title:|category\.title|item\.title|split\(|reverse\(/);
});

test("prepared talk edit modal includes manual English editing without auto-generation", () => {
  const modalStart = panelSource.indexOf("编辑话术");
  const modalSnippet = panelSource.slice(modalStart, modalStart + 1800);

  assert.match(modalSnippet, /English/);
  assert.match(modalSnippet, /value=\{draftEnglish\}/);
  assert.match(modalSnippet, /setDraftEnglish\(event\.target\.value\)/);
  assert.doesNotMatch(modalSnippet, /generateSpanish|generatePreparedTalkItems/);
});

test("prepared talk rendered ordinal does not mutate category title", () => {
  assert.doesNotMatch(panelSource, /title:\s*`.*toChineseOrdinal/);
  assert.doesNotMatch(panelSource, /category\.title\s*=\s*.*toChineseOrdinal/);
});

test("prepared talk ordinal supports second and twelfth categories", () => {
  assert.match(panelSource, /digits = \["", "一", "二"/);
  assert.match(panelSource, /if \(value < 20\) return `十\$\{digits\[value - 10\]\}`/);
});

test("prepared talk import opens the panel and prepared talks without expanding categories", () => {
  const importBody = getFunctionBody(panelSource, "importPreview");
  assert.match(importBody, /setIsOpen\(true\)/);
  assert.match(importBody, /setIsTalksOpen\(true\)/);
  assert.match(importBody, /setIsManagementOpen\(true\)/);
  assert.match(importBody, /scrollIntoView/);
  assert.doesNotMatch(importBody, /isCollapsed: false|isExpanded: true/);
});

test("prepared talk top-level collapse keeps generation and plan state in the component", () => {
  assert.match(panelSource, /const \[batchProgress, setBatchProgress\]/);
  assert.match(panelSource, /\{isOpen \? \(/);
  assert.doesNotMatch(panelSource, /return null;\s*\/\/.*isOpen/);
});

test("prepared talk reset completion only resets item status", () => {
  const resetBody = getFunctionBody(panelSource, "resetProgress");

  assert.match(resetBody, /status: "pending"/);
  assert.doesNotMatch(resetBody, /sourceText: ""|spanishText: ""|categories: \[\]/);
});

test("prepared talk collapsed state is persisted through the plan", () => {
  assert.match(panelSource, /isCollapsed: !current\.isCollapsed/);
  assert.match(panelSource, /isCollapsed: true/);
  assert.match(panelSource, /isCollapsed: false/);
});

test("prepared talk locked categories hide edit and delete actions", () => {
  assert.match(panelSource, /!\s*category\.isLocked \? \(/);
  assert.match(panelSource, /disabled=\{category\.isLocked\}/);
  assert.match(panelSource, /if \(category\.isLocked\) return category/);
  assert.match(panelSource, /!\s*category\.isLocked \? \(\s*<button type="button" disabled=\{!item\.sourceText\.trim\(\) \|\| item\.generationStatus === "generating"\}/);
});

test("prepared talk lock and delete buttons stop propagation", () => {
  assert.match(panelSource, /event\.stopPropagation\(\); updateCategory\(category\.id/);
  assert.match(panelSource, /event\.stopPropagation\(\); updatePlan\(\(current\) =>/);
});

test("prepared talk locked categories still allow playback, show, reuse, and completion", () => {
  const itemStart = panelSource.indexOf("AudioPlayerButton text={item.spanishText}");
  const itemSection = panelSource.slice(itemStart - 900, itemStart + 1800);

  assert.match(itemSection, /props\.onShowText\(item\.spanishText\)/);
  assert.match(itemSection, /AudioPlayerButton text=\{item\.spanishText\}/);
  assert.match(itemSection, /props\.onReuseText\(item\.sourceText\)/);
  assert.match(itemSection, /current\.status === "done" \? "pending" : "done"/);
});

test("prepared talk manual add supports categories and source-only items", () => {
  assert.match(panelSource, /function addCategory\(\)/);
  assert.match(panelSource, /function addItem\(\)/);
  assert.match(panelSource, /createItem\(newItemTitle, newItemSource/);
});

test("prepared talk plan is mounted above conversation panels", () => {
  const preparedIndex = clientSource.indexOf("<PreparedTalkPanel");
  const listenIndex = clientSource.indexOf("<ListenPanel");
  const speakIndex = clientSource.indexOf("<SpeakPanel");

  assert.equal(preparedIndex > -1, true);
  assert.equal(preparedIndex < listenIndex, true);
  assert.equal(preparedIndex < speakIndex, true);
});

test("prepared talks stay separate from conversation messages", () => {
  assert.match(panelSource, /upsertPreparedTalkPlan/);
  assert.doesNotMatch(panelSource, /ConversationSession|ConversationMessage|saveConversationSession|messages:/);
});

test("history record reuse buttons remain covered by regression tests", () => {
  assert.match(historySource, /给对方看/);
  assert.match(historySource, /修改再用/);
  assert.match(historyTestSource, /only my history messages show show, play, and reuse buttons/);
});

test("history playback and display remain read-only by regression tests", () => {
  assert.match(historyTestSource, /history playback is read-only and has no commit callback/);
  assert.match(historyTestSource, /history show opens the existing display overlay without committing or adding messages/);
  assert.match(historyTestSource, /reuse does not immediately call the Spanish generation flow/);
});
