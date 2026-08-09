"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useLocalStorage } from "@/components/use-local-storage";
import { useFavorites } from "@/components/favorites/use-favorites";
import { FavoriteButton } from "@/components/post/favorite-button";
import type { FeedItem } from "@/lib/feed/refresh";
import { resolveHackerNewsOutboundUrl } from "@/lib/hacker-news/links";
import { sourceLabel, sourceName } from "@/lib/posts/sources";
import { ACCESS_CODE_STORAGE_KEY } from "@/lib/storage/access-code";
import { FEED_STORAGE_KEY, isFeedResponse } from "@/lib/storage/feed-storage";

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

type DiscussionSummary = { summaryZh: string; commentCount: number };
const DISCUSSION_CACHE_PREFIX = "preddit:discussion:v1:";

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
  const reduceMotion = useReducedMotion();
  const feedSnapshot = useLocalStorage(FEED_STORAGE_KEY);
  const favorites = useFavorites();
  const [discussion, setDiscussion] = useState<DiscussionSummary | null>(null);
  const [discussionLoading, setDiscussionLoading] = useState(false);
  const [outboundUrl, setOutboundUrl] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const storedItem = useMemo<FeedItem | null>(() => {
    if (feedSnapshot) {
      try {
        const parsed: unknown = JSON.parse(feedSnapshot);
        if (isFeedResponse(parsed)) {
          const found = parsed.items.find((post) => post.id === id);
          if (found) return found;
        }
      } catch {
        // Fall through to the saved copy.
      }
    }
    return favorites.find((favorite) => favorite.item.id === id)?.item ?? null;
  }, [favorites, feedSnapshot, id]);
  // Feed and favorites supply this synchronously for in-app navigation.
  const item = initialItem ?? storedItem;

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
      const url =
        item.source === "hackernews"
          ? await resolveHackerNewsOutboundUrl(item.id, item.permalink)
          : item.permalink;
      if (active) setOutboundUrl(url);
    };
    void resolveOutboundUrl();

    return () => {
      active = false;
    };
  }, [item]);

  useEffect(() => {
    if (!isLeaving) return;

    const timer = window.setTimeout(
      () => {
        if (onClose) onClose();
        else router.back();
      },
      reduceMotion ? 120 : 240,
    );
    return () => window.clearTimeout(timer);
  }, [isLeaving, onClose, reduceMotion, router]);

  const goBack = () => {
    if (!isLeaving) setIsLeaving(true);
  };

  return (
    <motion.main
      className={overlay ? "post-detail post-detail--overlay" : "post-detail"}
      initial={{ x: "100%", opacity: 1 }}
      animate={
        isLeaving
          ? reduceMotion
            ? { x: 0, opacity: 0 }
            : { x: "100%", opacity: 1 }
          : { x: 0, opacity: 1 }
      }
      transition={
        isLeaving
          ? reduceMotion
            ? { duration: 0.12 }
            : { duration: 0.22, ease: [0.4, 0, 1, 1] }
          : reduceMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 420, damping: 42, bounce: 0 }
      }
    >
      <header className="detail-bar">
        <button type="button" className="icon-button" aria-label="返回" onClick={goBack}>
          <ArrowLeft size={23} />
        </button>
        <span>帖子详情</span>
        {item ? <FavoriteButton item={item} /> : <span className="detail-spacer" />}
      </header>

      {item ? (
        <article className="detail-article">
          <div className="detail-meta">
            <span>
              {sourceLabel(item)}
            </span>
            <span>{item.author}</span>
            <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
          </div>
          <h1>{item.translation?.titleZh ?? item.title}</h1>
          {item.translation?.summaryZh ? (
            <p className="detail-summary">{item.translation.summaryZh}</p>
          ) : null}
          {item.translation?.ideaSignalZh ? (
            <aside
              className="detail-signal"
              data-signal-level={item.translation.signalLevel ?? "context"}
            >
              <span>创业信号</span>
              <p>{item.translation.ideaSignalZh}</p>
            </aside>
          ) : null}
          {item.translation?.evidenceZh ? (
            <aside className="detail-evidence">
              <span>入选依据</span>
              <p>{item.translation.evidenceZh}</p>
            </aside>
          ) : null}
          <div className="detail-body">
            {item.translation?.bodyZh || item.body || "暂无正文"}
          </div>
          {item.translation && item.body ? (
            <section className="detail-original" aria-labelledby="original-title">
              <h2 id="original-title">原帖摘要</h2>
              <p>{item.body}</p>
            </section>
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
      ) : (
        <div className="detail-missing">
          <h1>找不到这篇帖子</h1>
          <p>帖子可能已从本设备的数据中移除。</p>
          <Link href="/">返回首页</Link>
        </div>
      )}
    </motion.main>
  );
}
