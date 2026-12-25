"use client";

import { X } from "lucide-react";

export type RefreshStage = "collecting" | "translating";

const stageLabels: Record<RefreshStage, string> = {
  collecting: "正在采集信息源…",
  translating: "正在翻译与提炼关键词…",
};

export function RefreshStageIndicator({ stage }: { stage: RefreshStage }) {
  return (
    <div className="feed-empty" role="status">
      {stageLabels[stage]}
    </div>
  );
}

type RefreshErrorCode =
  | "INVALID_ACCESS_CODE"
  | "ACCESS_CODE_NOT_CONFIGURED"
  | "REDDIT_RATE_LIMITED"
  | "REDDIT_UNAVAILABLE"
  | "HACKER_NEWS_UNAVAILABLE"
  | "SOURCES_UNAVAILABLE"
  | "COLLECT_FAILED"
  | "INVALID_COLLECTION"
  | "TRANSLATION_FAILED"
  | "REFRESH_FAILED";

const titles: Record<RefreshErrorCode, string> = {
  INVALID_ACCESS_CODE: "访问码不正确",
  ACCESS_CODE_NOT_CONFIGURED: "服务尚未配置",
  REDDIT_RATE_LIMITED: "Reddit 请求过于频繁",
  REDDIT_UNAVAILABLE: "Reddit RSS 暂时无法连接",
  HACKER_NEWS_UNAVAILABLE: "Hacker News 暂时无法连接",
  SOURCES_UNAVAILABLE: "信息源暂时不可用",
  COLLECT_FAILED: "信息采集没有完成",
  INVALID_COLLECTION: "采集结果已失效",
  TRANSLATION_FAILED: "中文翻译暂时不可用",
  REFRESH_FAILED: "刷新没有完成",
};

const formatCachedTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "此前";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

export function RefreshStatus({
  code,
  message,
  cachedAt,
  itemCount,
  onDismiss,
}: {
  code: RefreshErrorCode;
  message: string;
  cachedAt?: string;
  itemCount?: number;
  onDismiss?: () => void;
}) {
  return (
    <section role="alert" className="error-panel" aria-labelledby="refresh-error-title">
      {onDismiss ? (
        <button
          type="button"
          className="error-dismiss"
          aria-label="关闭提示"
          onClick={onDismiss}
        >
          <X size={14} strokeWidth={2} />
        </button>
      ) : null}
      <h2 id="refresh-error-title">{titles[code]}</h2>
      <p>{message}</p>
      {code === "TRANSLATION_FAILED" ? (
        <small>可在左上角切换模型后重试</small>
      ) : null}
      {cachedAt ? (
        <small>
          当前继续显示 {formatCachedTime(cachedAt)} 缓存的 {itemCount ?? 0} 篇内容
        </small>
      ) : null}
    </section>
  );
}

export type { RefreshErrorCode };
