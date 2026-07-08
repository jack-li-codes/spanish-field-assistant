import type { SpeechStatus as SpeechStatusType } from "@/lib/types/conversation";

const LABELS: Record<SpeechStatusType, string> = {
  idle: "可以开始",
  "requesting-permission": "正在请求麦克风权限",
  listening: "正在听",
  processing: "正在整理文字",
  recovering: "语音识别暂时中断，正在恢复",
  ready: "已停止，可以继续补充",
  error: "识别失败，请重试",
};

export function SpeechStatus({ status, error }: { status: SpeechStatusType; error?: string | null }) {
  return (
    <div className="text-[13px] leading-5 text-stone-500">
      <span className="font-medium text-stone-700">{LABELS[status]}</span>
      {error ? <span className="ml-1 text-red-700">{error}</span> : null}
    </div>
  );
}
