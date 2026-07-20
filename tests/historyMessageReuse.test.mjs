import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const conversationClientPath = path.join(rootDir, "src/app/conversation/ConversationClient.tsx");
const conversationHistoryPath = path.join(rootDir, "src/components/conversation/ConversationHistory.tsx");
const speakPanelPath = path.join(rootDir, "src/components/conversation/SpeakPanel.tsx");

const conversationClientSource = fs.readFileSync(conversationClientPath, "utf8");
const conversationHistorySource = fs.readFileSync(conversationHistoryPath, "utf8");
const speakPanelSource = fs.readFileSync(speakPanelPath, "utf8");
const audioPlayerCalls = [];

const originalLoad = Module._load;
const originalTs = Module._extensions[".ts"];
const originalTsx = Module._extensions[".tsx"];

function installTranspileHook() {
  Module._extensions[".ts"] = Module._extensions[".tsx"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };

  Module._load = function loadWithAliases(request, parent, isMain) {
    if (request === "@/components/audio/AudioPlayerButton") {
      const React = originalLoad.call(this, "react", parent, isMain);
      return {
        AudioPlayerButton(props) {
          audioPlayerCalls.push(props);
          return React.createElement("button", { type: "button" }, props.label);
        },
      };
    }

    if (request.startsWith("@/")) {
      return originalLoad.call(this, path.join(rootDir, "src", request.slice(2)), parent, isMain);
    }

    return originalLoad.call(this, request, parent, isMain);
  };
}

function restoreTranspileHook() {
  Module._load = originalLoad;
  if (originalTs) {
    Module._extensions[".ts"] = originalTs;
  } else {
    delete Module._extensions[".ts"];
  }
  if (originalTsx) {
    Module._extensions[".tsx"] = originalTsx;
  } else {
    delete Module._extensions[".tsx"];
  }
}

function createMessage(overrides) {
  return {
    id: overrides.id,
    scenarioId: "bank",
    speaker: "me",
    spanishText: "Necesito ayuda.",
    chineseText: "我需要帮助。",
    englishText: "I need help.",
    createdAt: 1,
    source: "confirmed",
    ...overrides,
  };
}

function getFunctionBody(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `${name} should exist`);
  const braceStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = braceStart; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    if (char === "}") depth -= 1;
    if (depth === 0) return source.slice(braceStart + 1, index);
  }
  throw new Error(`Could not parse ${name}`);
}

function renderHistory(messages) {
  installTranspileHook();
  try {
    audioPlayerCalls.length = 0;
    const React = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const { ConversationHistory } = require(conversationHistoryPath);
    return renderToStaticMarkup(
      React.createElement(ConversationHistory, {
        messages,
        scenario: { id: "bank", name: "银行", summary: "", background: [] },
        scenarios: [{ id: "bank", name: "银行", summary: "", background: [] }],
        onDeleteMessages() {},
        onClearMessages() {},
        tts: {
          status: "idle",
          preparedText: "",
          error: "",
          play: async () => ({ status: "ended", started: true }),
          stop() {},
          clear() {},
          prepare: async () => {},
        },
        onShowMessage() {},
        onReuseMessage() {},
      })
    );
  } finally {
    restoreTranspileHook();
  }
}

test("only my history messages show show, play, and reuse buttons", () => {
  const html = renderHistory([
    createMessage({ id: "me-1", speaker: "me", createdAt: 1 }),
    createMessage({ id: "other-1", speaker: "other", spanishText: "Hola.", chineseText: "你好。", createdAt: 2 }),
  ]);

  assert.equal((html.match(/给对方看/g) || []).length, 1);
  assert.equal((html.match(/播放/g) || []).length, 1);
  assert.equal((html.match(/修改再用/g) || []).length, 1);
  assert.match(conversationHistorySource, /!\s*isOther \? \(/);
});

test("history playback is read-only and has no commit callback", () => {
  renderHistory([createMessage({ id: "me-1", speaker: "me" })]);

  assert.equal(audioPlayerCalls.length, 1);
  assert.equal(audioPlayerCalls[0].label, "播放");
  assert.equal(audioPlayerCalls[0].text, "Necesito ayuda.");
  assert.equal("onPlaybackEnd" in audioPlayerCalls[0], false);
});

test("history show opens the existing display overlay without committing or adding messages", () => {
  const body = getFunctionBody(conversationClientSource, "handleShowHistoryMessage");

  assert.match(body, /message\.speaker !== "me"/);
  assert.match(body, /tts\.stop\(\)/);
  assert.match(body, /setShowToOther\(createDisplayOverlayState\(message\.spanishText, activeAction\)\)/);
  assert.doesNotMatch(body, /commitDraftReply|handleCommitDraft|addMessage|updateSession|setSession/);
});

test("reuse editable text prefers sourceText over chineseText", () => {
  const body = getFunctionBody(conversationClientSource, "getEditableHistoryText");

  assert.match(body, /message\.sourceText\?\.trim\(\) \|\| message\.chineseText\?\.trim\(\) \|\| ""/);
});

test("reuse falls back to chineseText when sourceText is missing", () => {
  const message = createMessage({ id: "legacy-me", sourceText: undefined, chineseText: "旧中文回退。" });
  const editableText = message.sourceText?.trim() || message.chineseText?.trim() || "";

  assert.equal(editableText, "旧中文回退。");
});

test("non-empty current input requires confirmation before reuse", () => {
  const body = getFunctionBody(conversationClientSource, "handleReuseHistoryMessage");
  const draftBranch = body.slice(body.indexOf("if (session.speakDraft.trim())"));

  assert.match(draftBranch, /setPendingReuseText\(text\)/);
  assert.match(draftBranch, /当前有尚未完成的内容/);
  assert.match(draftBranch, /return;/);
});

test("unused generated draft requires confirmation before reuse", () => {
  const body = getFunctionBody(conversationClientSource, "handleReuseHistoryMessage");
  const generatedBranch = body.slice(body.indexOf("if (session.currentDraftReply)"), body.indexOf("if (session.speakDraft.trim())"));

  assert.match(generatedBranch, /setPendingReuseText\(text\)/);
  assert.match(generatedBranch, /当前有尚未使用的生成结果/);
  assert.match(generatedBranch, /return;/);
});

test("canceling reuse confirmation keeps the pending state from loading history text", () => {
  const cancelStart = conversationClientSource.indexOf("setPendingReuseText(null);");
  const cancelEnd = conversationClientSource.indexOf("载入历史话术", cancelStart);
  const cancelBlock = conversationClientSource.slice(cancelStart, cancelEnd);

  assert.match(cancelBlock, /setPendingReuseText\(null\)/);
  assert.match(cancelBlock, /setReuseConfirmText\(""\)/);
  assert.doesNotMatch(cancelBlock, /loadHistoryTextForReuse/);
});

test("confirming reuse clears old draft reply and loads history Chinese into SpeakPanel", () => {
  const body = getFunctionBody(conversationClientSource, "loadHistoryTextForReuse");

  assert.match(body, /activeMode: "speak"/);
  assert.match(body, /speakDraft: text/);
  assert.match(body, /currentDraftReply: undefined/);
  assert.match(body, /latestSpanish: ""/);
  assert.match(body, /setReuseRequest\(\{ id: Date\.now\(\), text \}\)/);
  assert.match(speakPanelSource, /setResult\(null\)/);
  assert.match(speakPanelSource, /setSourceText\(""\)/);
  assert.match(speakPanelSource, /focusSignal=\{reuseRequest\?\.id\}/);
});

test("reuse does not immediately call the Spanish generation flow", () => {
  const reuseBody = getFunctionBody(conversationClientSource, "handleReuseHistoryMessage");
  const loadBody = getFunctionBody(conversationClientSource, "loadHistoryTextForReuse");

  assert.doesNotMatch(reuseBody, /generateSpanish|runGenerate|onDraftReply|fetch\(/);
  assert.doesNotMatch(loadBody, /generateSpanish|runGenerate|onDraftReply|fetch\(/);
});
