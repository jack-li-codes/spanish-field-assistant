# Spanish Field Assistant

西班牙语现场助手是一个移动端优先的墨西哥线下沟通工具。第一阶段目标是先把文字闭环做稳，再用语音识别和 TTS 增强体验。

## 当前功能

- 首页：内置 James 滑板课、Jack Telcel 新号码、酒店沟通、自由对话四个场景。
- 现场对话页：背景默认折叠，只突出“我想说”和“听对方说”。
- 我想说：中文/英文语音或文字输入，先形成可编辑草稿，确认后生成墨西哥现场可用西班牙语。
- 听对方说：固定 `es-MX` 识别或手动输入西语，输出中文意思、英文翻译、意图总结和建议西语回答。
- TTS：通过服务端 `/api/tts` 调 ElevenLabs，前端不接触 API key。
- 给对方看：全屏只显示西班牙语，大字号，底部保留播放和返回。
- 本地保存：保存当前场景、会话文字、草稿和最近生成结果；不保存原始录音。

## 技术架构

- Next.js App Router, React, TypeScript, Tailwind CSS
- AI routes:
  - `/api/generate-spanish`
  - `/api/interpret-spanish`
  - `/api/tts`
- Prompt 文件：
  - `src/lib/prompts/generateSpanishPrompt.ts`
  - `src/lib/prompts/interpretSpanishPrompt.ts`
- Speech provider：
  - `src/lib/speech/browserSpeechProvider.ts`
  - 统一接口在 `src/lib/speech/types.ts`
- TTS provider：
  - `src/lib/tts/elevenLabsProvider.ts`
  - 统一接口在 `src/lib/tts/types.ts`
- 本地保存：
  - `src/lib/storage/conversationStorage.ts`
  - `src/lib/storage/scenarioStorage.ts`

## 环境变量

复制 `.env.example` 为 `.env.local`，填入真实值：

```bash
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
```

所有 OpenAI 和 ElevenLabs 调用都经过服务端 API routes。不要创建 `NEXT_PUBLIC_*` API key。

## 本地启动

```bash
npm install
npm run dev
```

打开 http://localhost:3000。

## 检查命令

```bash
npm run lint
npm run typecheck
npm run build
```

## 使用的模型和 API

- 文本理解与生成：OpenAI Chat Completions，默认 `gpt-4o-mini`，可通过 `OPENAI_MODEL` 覆盖。
- 文字转语音：ElevenLabs Text to Speech，`eleven_multilingual_v2`。
- 第一阶段语音识别：浏览器 Web Speech API，支持 `zh-CN`、`en-US`、`es-MX`。

## 浏览器兼容

- Chrome 桌面和 Android Chrome 对 Web Speech API 支持较好。
- iOS Safari 对 Web Speech API 支持不稳定；语音不可用时页面会保留文字输入。
- 移动端浏览器可能要求用户手势后才能播放音频。
- TTS 失败时，西班牙语文字仍保留，可使用“给对方看”。

## 第一阶段未做

- 登录、多账号、云数据库、长期记忆、向量数据库。
- 复杂实时连续对话和自动代替用户开口。
- 原始录音长期保存。
- 场景编辑器和高级设置页。

## 下一阶段建议

- 增加服务端上传转写 provider，作为 iOS/Safari 兜底。
- 增加场景编辑页面和敏感信息自动脱敏。
- 增加 OpenAI TTS / browser speechSynthesis provider 对比。
- 增加 Playwright 移动端验收测试。
