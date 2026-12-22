"use client";

import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useFavorites } from "@/components/favorites/use-favorites";
import { FavoriteButton } from "@/components/post/favorite-button";
import { useHydrated } from "@/components/use-hydrated";
import { useLocalStorage } from "@/components/use-local-storage";
import type { FeedItem } from "@/lib/feed/refresh";
import { isHackerNewsDiscussionUrl } from "@/lib/hacker-news/links";
import { sourceLabel, sourceName } from "@/lib/posts/sources";
import { ACCESS_CODE_STORAGE_KEY } from "@/lib/storage/access-code";
import { FEED_STORAGE_KEY, parseFeedSnapshot } from "@/lib/storage/feed-storage";
import { readFeedFromIDB } from "@/lib/storage/idb-storage";

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
});

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : dateFormatter.format(date);
};

type DiscussionSummary = { summaryZh: string; commentCount: number };
const DISCUSSION_CACHE_PREFIX = "preddit:discussion:v1:";
type Phase = "entering" | "open" | "closing";
const signalLevelLabels = {
  strong: "强",
  watch: "观察",
  context: "背景",
} as const;

export function PostDetail({
  id,
  initialItem,
  onClose,
  overlay = false,
}: {
  id: string;
  initialItem?: FeedItem;
  onClose?: () => void;
  overlay?: boolean;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const feedSnapshot = useLocalStorage(FEED_STORAGE_KEY);
  const favorites = useFavorites();
  const [discussion, setDiscussion] = useState<DiscussionSummary | null>(null);
  const [discussionLoading, setDiscussionLoading] = useState(false);
  const [outboundUrl, setOutboundUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("entering");
  const [idbItem, setIdbItem] = useState<FeedItem | null>(null);
  const [idbSettled, setIdbSettled] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closeTimer = useRef<number | null>(null);

  const storedItem = useMemo<FeedItem | null>(() => {
    if (initialItem || !hydrated) return null;
    const parsed = parseFeedSnapshot(feedSnapshot);
    const found = parsed?.items.find((post) => post.id === id);
    if (found) return found;
    return favorites.find((favorite) => favorite.item.id === id)?.item ?? null;
  }, [favorites, feedSnapshot, hydrated, id, initialItem]);
  // Feed and favorites supply this synchronously for in-app navigation.
  const item = initialItem ?? storedItem ?? idbItem;

  useEffect(() => {
    if (phase !== "entering") return;
    const frame = window.requestAnimationFrame(() => setPhase("open"));
    return () => window.cancelAnimationFrame(frame);
  }, [phase]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!hydrated || item) return;
    let active = true;
    readFeedFromIDB().then((stored) => {
      if (!active) return;
      setIdbItem(stored?.items.find((post) => post.id === id) ?? null);
      setIdbSettled(true);
    });
    return () => {
      active = false;
    };
  }, [hydrated, id, item]);

  useEffect(() => {
    if (item?.source !== "hackernews") return;

    const cacheKey = DISCUSSION_CACHE_PREFIX + item.id;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as DiscussionSummary;
        if (parsed.summaryZh && parsed.commentCount > 0) {
          const timer = window.setTimeout(() => setDiscussion(parsed), 0);
          return () => window.clearTimeout(timer);
        }
      }
    } catch {
      // A missing or malformed local cache simply triggers a fresh request.
    }

    const controller = new AbortController();
    const load = async () => {
      setDiscussionLoading(true);
      try {
        const accessCode = localStorage.getItem(ACCESS_CODE_STORAGE_KEY) ?? "";
        const response = await fetch(`/api/discussion/${encodeURIComponent(item.id)}`, {
          headers: accessCode
            ? { "X-Preddit-Access-Code": accessCode }
            : {},
          signal: controller.signal,
        });
        if (!response.ok) return;
        const result = (await response.json()) as {
          summaryZh?: unknown;
          commentCount?: unknown;
        };
        if (
          typeof result.summaryZh !== "string" ||
          !result.summaryZh ||
          typeof result.commentCount !== "number" ||
          result.commentCount <= 0
        ) {
          return;
        }
        const summary = {
          summaryZh: result.summaryZh,
          commentCount: result.commentCount,
        };
        setDiscussion(summary);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(summary));
        } catch {
          // Discussion caching is optional.
        }
      } catch {
        // Discussion summaries are supplementary and should not block reading.
      } finally {
        if (!controller.signal.aborted) setDiscussionLoading(false);
      }
    };
    void load();

    return () => controller.abort();
  }, [item]);

  useEffect(() => {
    if (!item) return;

    let active = true;
    const resolveOutboundUrl = async () => {
      let url = item.permalink;
      if (item.source === "hackernews" && isHackerNewsDiscussionUrl(url)) {
        try {
          const accessCode = localStorage.getItem(ACCESS_CODE_STORAGE_KEY) ?? "";
          const response = await fetch(`/api/hn-link/${encodeURIComponent(item.id)}`, {
            headers: accessCode
              ? { "X-Preddit-Access-Code": accessCode }
              : {},
          });
          if (response.ok) {
            const data = (await response.json()) as { url?: unknown };
            if (typeof data.url === "string" && data.url) url = data.url;
          }
        } catch {
          // Keep the cached discussion link when the lookup is unavailable.
        }
      }
      if (active) setOutboundUrl(url);
    };
    void resolveOutboundUrl();

    return () => {
      active = false;
    };
  }, [item]);

  useEffect(() => {
    if (!overlay) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // 焦点落在标题，不落在返回键：移动端触摸打开时脚本聚焦按钮会描出焦点环。
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [overlay]);

  const goBack = useCallback(() => {
    if (phase === "closing") return;
    setPhase("closing");
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    closeTimer.current = window.setTimeout(
      () => {
        if (onClose) onClose();
        else router.back();
      },
      reduceMotion ? 120 : 240,
    );
  }, [onClose, phase, router]);

  useEffect(() => {
    if (!overlay) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") goBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack, overlay]);

  const loadingLocal = !item && (!hydrated || !idbSettled);
  const phaseClass =
    phase === "entering"
      ? " is-entering"
      : phase === "closing"
        ? " is-closing"
        : "";

  return (
    <main
      className={`post-detail${overlay ? " post-detail--overlay" : ""}${phaseClass}`}
    >
      <header className="detail-bar">
        <button
          type="button"
          className="icon-button"
          aria-label="返回"
          onClick={goBack}
        >
          <ArrowLeft size={22} strokeWidth={1.8} />
        </button>
        <span>帖子详情</span>
        {item ? <FavoriteButton item={item} /> : <span className="detail-spacer" />}
      </header>

      {item ? (
        <article className="detail-article">
          <div className="detail-meta">
            <span className="detail-source">{sourceLabel(item)}</span>
            <span>{item.author}</span>
            <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
          </div>
          <h1 ref={titleRef} tabIndex={-1}>
            {item.translation?.titleZh ?? item.title}
          </h1>
          {item.translation?.summaryZh ? (
            <p className="detail-summary">{item.translation.summaryZh}</p>
          ) : null}
          {item.translation?.ideaSignalZh ? (
            <aside
              className="detail-signal"
              data-signal-level={item.translation.signalLevel ?? "context"}
            >
              <span>
                创业信号 ·{" "}
                {signalLevelLabels[item.translation.signalLevel ?? "context"]}
              </span>
              <p>{item.translation.ideaSignalZh}</p>
            </aside>
          ) : null}
          {item.translation?.evidenceZh ? (
            <aside className="detail-evidence">
              <span>入选依据</span>
              <p>{item.translation.evidenceZh}</p>
            </aside>
          ) : null}
          <div
            className={
              item.translation?.bodyZh || !item.body
                ? "detail-body"
                : "detail-body is-raw"
            }
          >
            {item.translation?.bodyZh || item.body || "暂无正文"}
          </div>
          {item.translation && item.body ? (
            <details className="detail-original">
              <summary>原帖摘要</summary>
              <p>{item.body}</p>
            </details>
          ) : null}
          {discussionLoading ? (
            <section className="detail-discussion" aria-label="热门讨论总结加载中">
              <h2>热门讨论</h2>
              <p>正在整理讨论…</p>
            </section>
          ) : discussion ? (
            <section className="detail-discussion" aria-labelledby="discussion-title">
              <h2 id="discussion-title">热门讨论</h2>
              <p>{discussion.summaryZh}</p>
              <span>基于前 {discussion.commentCount} 条高排名评论</span>
            </section>
          ) : null}
          {outboundUrl ? (
            <a
              className="reddit-link"
              href={outboundUrl}
              target="_blank"
              rel="noreferrer"
            >
              {item.source === "hackernews"
                ? new URL(outboundUrl).hostname === "news.ycombinator.com"
                  ? "在 Hacker News 查看讨论"
                  : "查看原文"
                : `查看 ${sourceName(item.source)} 原文`}
              <ExternalLink size={16} />
            </a>
          ) : null}
        </article>
      ) : loadingLocal ? (
        <div className="detail-loading" role="status">
          正在读取本地内容…
        </div>
      ) : (
        <div className="detail-missing">
          <h1>找不到这篇帖子</h1>
          <p>帖子可能已从本设备的数据中移除。</p>
          <Link href="/">返回首页</Link>
        </div>
      )}
    </main>
  );
}
