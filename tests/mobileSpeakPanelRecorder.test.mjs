import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const speakPanelPath = path.join(rootDir, "src/components/conversation/SpeakPanel.tsx");
const listenPanelPath = path.join(rootDir, "src/components/conversation/ListenPanel.tsx");
const providerPath = path.join(rootDir, "src/lib/speech/mediaRecorderTranscriptionProvider.ts");

const speakPanelSource = fs.readFileSync(speakPanelPath, "utf8");
const listenPanelSource = fs.readFileSync(listenPanelPath, "utf8");
const providerSource = fs.readFileSync(providerPath, "utf8");

test("mobile SpeakPanel uses MediaRecorder while desktop keeps Browser Speech", () => {
  assert.match(speakPanelSource, /useMediaRecorderTranscriptionProvider\(mobileSpeechLanguage\)/);
  assert.match(speakPanelSource, /useBrowserSpeechProvider\(detectInputLanguage\(props\.draft \|\| "我想说"\)\)/);
  assert.match(speakPanelSource, /const useMobileSpeechFallback = useIsMobileBrowser\(\)/);
  assert.match(speakPanelSource, /import \{ isMobileBrowser \} from "@\/lib\/platform\/mobile"/);
});

test("mobile SpeakPanel manually starts and stops the recorder without starting Browser Speech", () => {
  const startStart = speakPanelSource.indexOf("const startSpeech = useCallback");
  const startEnd = speakPanelSource.indexOf("const stopSpeech = useCallback", startStart);
  const startBody = speakPanelSource.slice(startStart, startEnd);
  const stopStart = speakPanelSource.indexOf("const stopSpeech = useCallback");
  const stopEnd = speakPanelSource.indexOf("const clearAndReset = useCallback", stopStart);
  const stopBody = speakPanelSource.slice(stopStart, stopEnd);

  assert.match(startBody, /if \(useMobileSpeechFallback\)/);
  assert.match(startBody, /requestMobileSpeechStart\(\)/);
  assert.match(startBody, /speech\.start\(\)/);
  assert.match(stopBody, /mobileSpeech\.stopRecording\(\)/);
  assert.match(stopBody, /speech\.stop\(\)/);
});

test("mobile SpeakPanel locks language per manual start request before recording", () => {
  assert.match(speakPanelSource, /const \[mobileSpeechLanguage, setMobileSpeechLanguage\] = useState<LanguageCode>\("zh-CN"\)/);
  assert.match(speakPanelSource, /setMobileSpeechLanguage\(detectInputLanguage\(draftRef\.current \|\| "我想说"\)\)/);
  assert.match(speakPanelSource, /void mobileSpeech\.startRecording\(\)/);
});

test("switching tabs does not auto-start SpeakPanel mobile recording", () => {
  assert.doesNotMatch(speakPanelSource, /useEffect\(\(\) => \{\s*void mobileSpeech\.startRecording\(\)/);
  assert.match(speakPanelSource, /mobileStartRequestId === lastStartedMobileRequestIdRef\.current/);
});

test("mobile SpeakPanel appends transcribed text to the draft instead of replacing it", () => {
  const transcriptStart = speakPanelSource.indexOf("if (!useMobileSpeechFallback || !mobileSpeech.transcript) return");
  const transcriptEnd = speakPanelSource.indexOf("async function runGenerate", transcriptStart);
  const transcriptBody = speakPanelSource.slice(transcriptStart, transcriptEnd);

  assert.match(transcriptBody, /mobileSpeech\.consumeTranscript\(\)/);
  assert.match(transcriptBody, /appendCommittedTranscript\(draftRef\.current, committedText\)/);
  assert.match(transcriptBody, /onDraftChange\(next\)/);
  assert.doesNotMatch(transcriptBody, /runGenerate/);
});

test("continue supplement uses the same SpeakPanel recording flow", () => {
  assert.match(speakPanelSource, /onClick=\{startSpeech\}/);
  assert.doesNotMatch(speakPanelSource, /onClick=\{speech\.start\}/);
});

test("clear and retry resets mobile recorder, cancels desktop speech, and stays manual idle", () => {
  const clearStart = speakPanelSource.indexOf("const clearAndReset = useCallback");
  const clearEnd = speakPanelSource.indexOf("useEffect(() =>", clearStart);
  const clearBody = speakPanelSource.slice(clearStart, clearEnd);

  assert.match(clearBody, /mobileSpeech\.reset\(\)/);
  assert.match(clearBody, /speech\.cancel\(\)/);
  assert.match(clearBody, /onDraftChange\(""\)/);
  assert.doesNotMatch(clearBody, /startRecording\(\)/);
  assert.doesNotMatch(clearBody, /speech\.start\(\)/);
});

test("SpeakPanel unmount relies on recorder cleanup to cancel transcription and release microphone", () => {
  assert.match(providerSource, /return \(\) => \{\s*reset\(\);\s*\};/);
  assert.match(providerSource, /cancelTranscriptionRequest\(\)/);
  assert.match(providerSource, /target\?\.getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/);
});

test("SpeakPanel record button reuses explicit mobile recorder states", () => {
  assert.match(speakPanelSource, /state=\{useMobileSpeechFallback \? mobileRecordButtonState : undefined\}/);
  assert.match(speakPanelSource, /mobileSpeech\.status === "starting"/);
  assert.match(speakPanelSource, /mobileSpeech\.status === "transcribing"/);
  assert.match(speakPanelSource, /正在打开麦克风…/);
  assert.match(speakPanelSource, /正在转写…/);
});

test("ListenPanel recorder flow is not functionally modified by the SpeakPanel mobile change", () => {
  assert.match(listenPanelSource, /useMediaRecorderTranscriptionProvider\("es-MX"\)/);
  assert.match(listenPanelSource, /const resetListenRound = useCallback/);
  const resetStart = listenPanelSource.indexOf("const resetListenRound = useCallback");
  const resetEnd = listenPanelSource.indexOf("const startListenRound = useCallback", resetStart);
  const resetBody = listenPanelSource.slice(resetStart, resetEnd);
  assert.doesNotMatch(resetBody, /mobileSpeech\.startRecording\(\)/);
});
