"use client";

import { useMemo, useState } from "react";
import { Download, Eye, RotateCcw, Trash2 } from "lucide-react";
import { loadAllConversationSessions } from "@/lib/storage/conversationStorage";
import type { ConversationMessage } from "@/lib/types/conversation";
import type { Scenario } from "@/lib/types/scenario";
import type { TtsProvider } from "@/lib/tts/types";
import { cn } from "@/lib/utils";
import { AudioPlayerButton } from "@/components/audio/AudioPlayerButton";

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString("en-CA");
}

function MessageText({ text, strong = false }: { text?: string; strong?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const clean = (text || "").trim();
  if (!clean) return null;

  const long = clean.length > 96;

  return (
    <div>
      <p
        className={cn(
          "whitespace-pre-wrap text-[14px] leading-5",
          strong ? "font-medium text-stone-950" : "text-stone-600",
          long && !expanded && "line-clamp-2"
        )}
      >
        {clean}
      </p>
      {long ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 text-[12px] font-medium text-stone-400 underline underline-offset-2"
        >
          {expanded ? "收起" : "展开"}
        </button>
      ) : null}
    </div>
  );
}

function EnglishBlock({ text }: { text?: string }) {
  const [expanded, setExpanded] = useState(false);
  const clean = (text || "").trim();
  if (!clean) return null;

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="text-[12px] font-medium text-stone-400 hover:text-stone-700"
      >
        English
      </button>
      {expanded ? (
        <p className="mt-1 whitespace-pre-wrap text-[13px] leading-5 text-stone-500">{clean}</p>
      ) : null}
    </div>
  );
}

function MessageItem({
  message,
  fullTime = false,
  tts,
  onShow,
  onReuse,
}: {
  message: ConversationMessage;
  fullTime?: boolean;
  tts?: TtsProvider;
  onShow?: (message: ConversationMessage) => void;
  onReuse?: (message: ConversationMessage) => void;
}) {
  const isOther = message.speaker === "other";
  const editableText = message.sourceText?.trim() || message.chineseText?.trim() || "";

  return (
    <article
      className={cn(
        "rounded-[10px] border-l-2 bg-white/70 px-3 py-2.5",
        isOther ? "border-blue-300" : "border-emerald-300"
      )}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <time className="shrink-0 text-[12px] text-stone-400">
          {fullTime ? formatTime(message.createdAt) : formatTime(message.createdAt)}
        </time>
        <p className={cn("text-[12px] font-semibold", isOther ? "text-blue-700" : "text-emerald-700")}>
          {isOther ? "对方" : "我"}
        </p>
      </div>
      <div className="space-y-1.5">
        <MessageText text={message.spanishText} strong />
        <MessageText text={message.chineseText} />
        <EnglishBlock text={message.englishText} />
      </div>
      {!isOther ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {onShow ? (
            <button
              type="button"
              onClick={() => onShow(message)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 text-[13px] font-semibold text-stone-900"
            >
              <Eye size={15} />
              给对方看
            </button>
          ) : null}
          {tts ? (
            <AudioPlayerButton
              text={message.spanishText}
              tts={tts}
              label="播放"
              variant="secondary"
            />
          ) : null}
          {onReuse ? (
            <button
              type="button"
              disabled={!editableText}
              onClick={() => onReuse(message)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-emerald-50 px-3 text-[13px] font-semibold text-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw size={15} />
              修改再用
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function groupByDate(messages: ConversationMessage[]) {
  return messages.reduce<Array<{ date: string; messages: ConversationMessage[] }>>((groups, message) => {
    const date = formatDate(message.createdAt);
    const current = groups[groups.length - 1];
    if (current?.date === date) {
      current.messages.push(message);
    } else {
      groups.push({ date, messages: [message] });
    }
    return groups;
  }, []);
}

function exportMessages(params: {
  scenario: Scenario;
  messages: ConversationMessage[];
  allScenarios?: Scenario[];
  all?: boolean;
  format: "txt" | "md";
}) {
  const title = params.all ? "Spanish Field Assistant - All scenarios" : params.scenario.name;
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  lines.push(`导出时间：${new Date().toLocaleString("zh-CN", { hour12: false })}`);
  lines.push("");
  if (!params.all) {
    lines.push("## 场景背景");
    if (params.scenario.summary) lines.push(params.scenario.summary);
    for (const item of params.scenario.background) lines.push(`- ${item}`);
    if (params.scenario.facts?.length) {
      lines.push("");
      lines.push("已知事实：");
      for (const fact of params.scenario.facts) lines.push(`- ${fact.label}: ${fact.value}`);
    }
    if (params.scenario.goals?.length) {
      lines.push("");
      lines.push("目标：");
      for (const goal of params.scenario.goals) lines.push(`- ${goal}`);
    }
    lines.push("");
  }
  lines.push("## 对话记录");
  let lastDate = "";
  for (const message of params.messages.sort((a, b) => a.createdAt - b.createdAt)) {
    const date = formatDate(message.createdAt);
    if (date !== lastDate) {
      lines.push("");
      lines.push(`### ${date}`);
      lastDate = date;
    }
    const scenarioName = params.allScenarios?.find((scenario) => scenario.id === message.scenarioId)?.name;
    lines.push("");
    lines.push(`#### ${formatTime(message.createdAt)} ${message.speaker === "other" ? "对方" : "我"}${params.all && scenarioName ? ` · ${scenarioName}` : ""}`);
    if (message.spanishText) lines.push(`Spanish:\n${message.spanishText}`);
    if (message.chineseText) lines.push(`中文：\n${message.chineseText}`);
    if (message.englishText) lines.push(`English:\n${message.englishText}`);
  }
  return params.format === "txt" ? lines.map((line) => line.replace(/^#+\s*/g, "")).join("\n") : lines.join("\n");
}

function downloadText(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ConversationHistory({
  messages,
  scenario,
  scenarios,
  onDeleteMessages,
  onClearMessages,
  tts,
  onShowMessage,
  onReuseMessage,
}: {
  messages: ConversationMessage[];
  scenario: Scenario;
  scenarios: Scenario[];
  onDeleteMessages: (ids: string[]) => void;
  onClearMessages: () => void;
  tts: TtsProvider;
  onShowMessage: (message: ConversationMessage) => void;
  onReuseMessage: (message: ConversationMessage) => void;
}) {
  const ordered = useMemo(
    () =>
      [...messages]
        .filter((message) => message.scenarioId === scenario.id && message.spanishText?.trim())
        .sort((a, b) => a.createdAt - b.createdAt),
    [messages, scenario.id]
  );
  const recent = ordered.slice(-4);
  const grouped = groupByDate(ordered);
  const [isManaging, setIsManaging] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmText, setConfirmText] = useState("");
  const [confirmMode, setConfirmMode] = useState<"selected" | "clear" | null>(null);
  const [exportNotice, setExportNotice] = useState("");
  const [isRecentExpanded, setIsRecentExpanded] = useState(false);

  const selectedCount = selectedIds.length;

  function toggleSelected(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function deleteSelected() {
    if (!selectedIds.length) return;
    setConfirmMode("selected");
    setConfirmText(`删除 ${selectedIds.length} 条消息？删除后无法恢复。`);
  }

  async function copyCurrent() {
    const text = exportMessages({ scenario, messages: ordered, allScenarios: scenarios, format: "txt" });
    await navigator.clipboard.writeText(text);
    setExportNotice("已复制");
    window.setTimeout(() => setExportNotice(""), 1800);
  }

  function exportCurrent(format: "txt" | "md") {
    const text = exportMessages({ scenario, messages: ordered, allScenarios: scenarios, format });
    downloadText(`${scenario.name}.${format}`, text, format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8");
  }

  function exportAll(format: "txt" | "md") {
    const allMessages = loadAllConversationSessions(scenario.id)
      .flatMap((session) => session.messages)
      .filter((message) => message.spanishText?.trim())
      .sort((a, b) => a.createdAt - b.createdAt);
    const text = exportMessages({ scenario, messages: allMessages, allScenarios: scenarios, all: true, format });
    downloadText(`Spanish Field Assistant all.${format}`, text, format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8");
  }

  function mailCurrent() {
    const text = exportMessages({ scenario, messages: ordered, allScenarios: scenarios, format: "txt" });
    const url = `mailto:?subject=${encodeURIComponent(`Spanish conversation - ${scenario.name}`)}&body=${encodeURIComponent(text)}`;
    if (url.length > 1800) {
      setExportNotice("内容较长，请复制或下载后发送。");
      window.setTimeout(() => setExportNotice(""), 2400);
      return;
    }
    window.location.href = url;
  }

  if (!ordered.length) return null;

  return (
    <section className="space-y-3">
      <div className="rounded-[16px] bg-white px-3 py-2.5 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
          <h2 className="text-[14px] font-semibold text-stone-700">最近消息（{ordered.length}）</h2>
          <div className="flex shrink-0 items-center gap-3">
            <span className="text-[12px] font-medium text-stone-400">完整记录</span>
            <button
              type="button"
              onClick={() => setIsRecentExpanded((value) => !value)}
              className="text-[13px] font-semibold text-stone-700 underline underline-offset-2"
            >
              {isRecentExpanded ? "收起" : "展开"}
            </button>
          </div>
        </div>
        {isRecentExpanded ? (
          <div className="mt-2 space-y-1.5">
            {recent.map((message) => (
              <MessageItem key={message.id} message={message} tts={tts} onShow={onShowMessage} onReuse={onReuseMessage} />
            ))}
          </div>
        ) : null}
      </div>

      {ordered.length ? (
        <details className="rounded-[16px] bg-white px-3 py-3 shadow-[0_1px_0_rgba(28,25,23,0.08)]">
          <summary className="cursor-pointer text-[14px] font-semibold text-stone-700">
            完整记录（{ordered.length}）
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setIsManaging((value) => !value)} className="min-h-10 rounded-full bg-stone-100 px-3 text-[13px] font-medium text-stone-700">
              管理
            </button>
            <details className="relative">
              <summary className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-stone-100 px-3 text-[13px] font-medium text-stone-700">
                <Download size={14} />
                导出
              </summary>
              <div className="mt-2 space-y-2 rounded-[14px] bg-stone-50 p-2 text-[13px]">
                <button type="button" onClick={copyCurrent} className="block min-h-9 w-full rounded-lg px-2 text-left text-stone-700">复制当前场景</button>
                <button type="button" onClick={() => exportCurrent("md")} className="block min-h-9 w-full rounded-lg px-2 text-left text-stone-700">下载当前 Markdown</button>
                <button type="button" onClick={() => exportCurrent("txt")} className="block min-h-9 w-full rounded-lg px-2 text-left text-stone-700">下载当前 TXT</button>
                <button type="button" onClick={mailCurrent} className="block min-h-9 w-full rounded-lg px-2 text-left text-stone-700">通过邮件发送</button>
                <button type="button" onClick={() => exportAll("md")} className="block min-h-9 w-full rounded-lg px-2 text-left text-stone-700">下载全部 Markdown</button>
                <button type="button" onClick={() => exportAll("txt")} className="block min-h-9 w-full rounded-lg px-2 text-left text-stone-700">下载全部 TXT</button>
              </div>
            </details>
            {exportNotice ? <span className="self-center text-[12px] text-stone-500">{exportNotice}</span> : null}
          </div>
          {isManaging ? (
            <div className="mt-3 flex flex-wrap gap-2 rounded-[14px] bg-stone-50 p-2">
              <button type="button" onClick={() => setSelectedIds(ordered.map((message) => message.id))} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700">全选当前场景</button>
              <button type="button" onClick={() => setSelectedIds([])} className="min-h-10 rounded-full bg-white px-3 text-[13px] font-medium text-stone-700">取消全选</button>
              <button type="button" disabled={!selectedCount} onClick={deleteSelected} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-red-50 px-3 text-[13px] font-medium text-red-700 disabled:opacity-40">
                <Trash2 size={14} />
                删除所选{selectedCount ? `（${selectedCount}）` : ""}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmMode("clear");
                  setConfirmText(`清空当前场景 ${ordered.length} 条消息？删除后无法恢复。`);
                }}
                className="min-h-10 rounded-full bg-red-50 px-3 text-[13px] font-medium text-red-700"
              >
                清空当前场景
              </button>
            </div>
          ) : null}
          <div className="mt-3 space-y-4">
            {grouped.map((group) => (
              <section key={group.date} className="space-y-1.5">
                <div className="sticky top-[70px] z-10 bg-white/90 px-1 py-1 text-[12px] font-semibold text-stone-400 backdrop-blur">
                  {group.date}
                </div>
                {group.messages.map((message) => (
                  <div key={message.id} className="flex gap-2">
                    {isManaging ? (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(message.id)}
                        onChange={() => toggleSelected(message.id)}
                        className="mt-3 size-5 shrink-0 accent-stone-900"
                        aria-label="选择消息"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <MessageItem message={message} fullTime tts={tts} onShow={onShowMessage} onReuse={onReuseMessage} />
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
          {confirmText ? (
            <div className="fixed inset-0 z-50 flex items-end bg-stone-950/30 p-3 sm:items-center sm:justify-center">
              <section className="w-full max-w-sm rounded-[20px] bg-white p-4 shadow-2xl">
                <p className="text-[16px] font-semibold text-stone-950">{confirmText}</p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmText("");
                      setConfirmMode(null);
                    }}
                    className="min-h-11 flex-1 rounded-full border border-stone-300 text-[14px] font-semibold text-stone-800"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmMode === "selected") {
                        onDeleteMessages(selectedIds);
                        setSelectedIds([]);
                      } else if (confirmMode === "clear") {
                        onClearMessages();
                        setSelectedIds([]);
                      }
                      setConfirmText("");
                      setConfirmMode(null);
                    }}
                    className="min-h-11 flex-1 rounded-full bg-red-600 text-[14px] font-semibold text-white"
                  >
                    确认删除
                  </button>
                </div>
              </section>
            </div>
          ) : null}
        </details>
      ) : null}
    </section>
  );
}
