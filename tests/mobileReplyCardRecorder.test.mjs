import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const replyCardPath = path.join(rootDir, "src/components/conversation/ReplyCard.tsx");
const listenPanelPath = path.join(rootDir, "src/components/conversation/ListenPanel.tsx");
const providerPath = path.join(rootDir, "src/lib/speech/mediaRecorderTranscriptionProvider.ts");

const replyCardSource = fs.readFileSync(replyCardPath, "utf8");
const listenPanelSource = fs.readFileSync(listenPanelPath, "utf8");
const providerSource = fs.readFileSync(providerPath, "utf8");

test("mobile ReplyCard Chinese voice edit uses MediaRecorder while desktop keeps Browser Speech", () => {
  assert.match(replyCardSource, /useMediaRecorderTranscriptionProvider\("zh-CN"\)/);
  assert.match(replyCardSource, /useBrowserSpeechProvider\("zh-CN"\)/);
  assert.match(replyCardSource, /const useMobileSpeechFallback = useIsMobileBrowser\(\)/);
  assert.match(replyCardSource, /import \{ isMobileBrowser \} from "@\/lib\/platform\/mobile"/);
});

test("mobile ReplyCard voice edit starts MediaRecorder and does not start Browser Speech", () => {
  const startStart = replyCardSource.indexOf("const startVoiceEdit = () =>");
  const startEnd = replyCardSource.indexOf("const stopVoiceEdit = () =>", startStart);
  const startBody = replyCardSource.slice(startStart, startEnd);

  assert.match(startBody, /if \(useMobileSpeechFallback\)/);
  assert.match(startBody, /startMobileEditRecording\(\)/);
  assert.match(startBody, /return;/);
  assert.match(startBody, /editSpeech\.start\(\)/);
});

test("mobile ReplyCard voice edit stops MediaRecorder manually", () => {
  const stopStart = replyCardSource.indexOf("const stopVoiceEdit = () =>");
  const stopEnd = replyCardSource.indexOf("const clearEditSuggestion = () =>", stopStart);
  const stopBody = replyCardSource.slice(stopStart, stopEnd);

  assert.match(stopBody, /stopMobileEditRecording\(\)/);
  assert.match(stopBody, /editSpeech\.stop\(\)/);
});

test("mobile ReplyCard transcript writes to editor without auto-submitting update", () => {
  const transcriptStart = replyCardSource.indexOf("if (!useMobileSpeechFallback || editMode !== \"zh-CN\"");
  const transcriptEnd = replyCardSource.indexOf("useEffect(() => {\n    return () =>", transcriptStart);
  const transcriptBody = replyCardSource.slice(transcriptStart, transcriptEnd);

  assert.match(transcriptBody, /consumeMobileEditTranscript\(\)/);
  assert.match(transcriptBody, /applyVoiceDictationText/);
  assert.match(transcriptBody, /setEditText/);
  assert.doesNotMatch(transcriptBody, /submitUpdate/);
  assert.doesNotMatch(transcriptBody, /onUpdateIntent/);
});

test("clear suggestion, cancel, submit success, and open editor reset mobile recorder", () => {
  const clearStart = replyCardSource.indexOf("const clearEditSuggestion = () =>");
  const clearEnd = replyCardSource.indexOf("const closeEditor = () =>", clearStart);
  const clearBody = replyCardSource.slice(clearStart, clearEnd);
  const closeStart = replyCardSource.indexOf("const closeEditor = () =>");
  const closeEnd = replyCardSource.indexOf("const submitUpdate = async", closeStart);
  const closeBody = replyCardSource.slice(closeStart, closeEnd);
  const submitStart = replyCardSource.indexOf("const submitUpdate = async");
  const submitEnd = replyCardSource.indexOf("const markCommitted", submitStart);
  const submitBody = replyCardSource.slice(submitStart, submitEnd);
  const openStart = replyCardSource.indexOf("const openEditor =");
  const openEnd = replyCardSource.indexOf("const startVoiceEdit", openStart);
  const openBody = replyCardSource.slice(openStart, openEnd);

  assert.match(clearBody, /resetMobileEditSpeech\(\)/);
  assert.match(clearBody, /setEditText\(clearVoiceDictationText\(\)\)/);
  assert.match(closeBody, /resetMobileEditSpeech\(\)/);
  assert.match(closeBody, /setEditMode\(null\)/);
  assert.match(submitBody, /await props\.onUpdateIntent/);
  assert.match(submitBody, /resetMobileEditSpeech\(\)/);
  assert.match(openBody, /resetMobileEditSpeech\(\)/);
});

test("ReplyCard unmount resets mobile recorder without per-render cleanup", () => {
  assert.match(replyCardSource, /return \(\) => \{\s*resetMobileEditSpeech\(\);\s*\};/);
  assert.match(replyCardSource, /\}, \[resetMobileEditSpeech\]\);/);
  assert.doesNotMatch(replyCardSource, /\}, \[mobileEditSpeech\]\);/);
});

test("old mobile edit transcription cannot write into a closed or new editor state", () => {
  const transcriptStart = replyCardSource.indexOf("if (!useMobileSpeechFallback || editMode !== \"zh-CN\"");
  const transcriptEnd = replyCardSource.indexOf("useEffect(() => {\n    return () =>", transcriptStart);
  const transcriptBody = replyCardSource.slice(transcriptStart, transcriptEnd);

  assert.match(transcriptBody, /editMode !== "zh-CN"/);
  assert.match(providerSource, /sessionIdRef\.current \+= 1/);
  assert.match(providerSource, /if \(sessionIdRef\.current !== sessionId\) return/g);
});

test("mobile ReplyCard edit button exposes manual recorder states", () => {
  assert.match(replyCardSource, /mobileEditButtonState === "starting"/);
  assert.match(replyCardSource, /mobileEditButtonState === "recording"/);
  assert.match(replyCardSource, /mobileEditButtonState === "transcribing"/);
  assert.match(replyCardSource, /正在打开麦克风…/);
  assert.match(replyCardSource, /正在转写…/);
});

test("Listen to mobile ReplyCard edit to Listen sequence stays on MediaRecorder", () => {
  assert.match(listenPanelSource, /useMediaRecorderTranscriptionProvider\("es-MX"\)/);
  assert.match(replyCardSource, /useMediaRecorderTranscriptionProvider\("zh-CN"\)/);
  const listenResetStart = listenPanelSource.indexOf("const resetListenRound = useCallback");
  const listenResetEnd = listenPanelSource.indexOf("const startListenRound = useCallback", listenResetStart);
  const listenResetBody = listenPanelSource.slice(listenResetStart, listenResetEnd);
  assert.match(listenResetBody, /mobileSpeech\.reset\(\)/);
  assert.doesNotMatch(listenResetBody, /mobileSpeech\.startRecording\(\)/);
});

test("ListenPanel recorder flow remains unchanged by ReplyCard mobile edit fix", () => {
  assert.match(listenPanelSource, /const mobileSpeech = useMediaRecorderTranscriptionProvider\("es-MX"\)/);
  assert.match(listenPanelSource, /state=\{useMobileSpeechFallback \? mobileRecordButtonState : undefined\}/);
});
