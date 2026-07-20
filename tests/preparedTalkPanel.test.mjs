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
  assert.doesNotMatch(saveEditBody, /categories:\s*\[/);
  assert.doesNotMatch(saveEditBody, /messages:/);
});

test("prepared talk single regeneration only updates the current item", () => {
  const regenerateBody = getFunctionBody(panelSource, "regenerateItem");

  assert.match(regenerateBody, /generateSpanish\(\{ sourceText: item\.sourceText/);
  assert.match(regenerateBody, /updateItem\(categoryId, item\.id/);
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
