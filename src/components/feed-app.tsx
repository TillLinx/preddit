"use client";

import { LockKeyhole, RefreshCw, Star } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useHydrated } from "@/components/use-hydrated";
import { useLocalStorage } from "@/components/use-local-storage";
import { CategoryFilter } from "@/components/feed/category-filter";
import { KeywordHeat } from "@/components/feed/keyword-heat";
import { PostList } from "@/components/feed/post-list";
import {
  RefreshStatus,
  RefreshStageIndicator,
  type RefreshErrorCode,
  type RefreshStage,
} from "@/components/feed/refresh-status";
import { FavoritesSheet } from "@/components/favorites/favorites-sheet";
import { useFavorites } from "@/components/favorites/use-favorites";
import { ModelSelector } from "@/components/model-selector";
import { PostDetail } from "@/components/post/post-detail";
import {
  DEFAULT_DASHSCOPE_MODEL,
  type CachedKeywords,
} from "@/lib/feed/cache-protocol";
import type { FeedItem, FeedResponse } from "@/lib/feed/refresh";
import {
  feedCategoryHref,
  parseCategorySearch,
  type FeedCategory,
} from "@/lib/feed/navigation";
import { ACCESS_CODE_STORAGE_KEY } from "@/lib/storage/access-code";
import {
  FEED_STORAGE_KEY,
  isFeedResponse,
  parseFeedSnapshot,
  writeFeedToBrowser,
} from "@/lib/storage/feed-storage";
import { readFeedFromIDB, writeFeedToIDB } from "@/lib/storage/idb-storage";
import { MODEL_STORAGE_KEY } from "@/lib/storage/model-selection";
import { notifyStorageChange } from "@/lib/storage/storage";
import {
  readSeenPostIdsFromBrowser,
  readTranslationCacheFromBrowser,
  writeSeenPostIdsToBrowser,
  writeTranslationCacheToBrowser,
} from "@/lib/storage/translation-cache";
import { isSupportedModel } from "@/lib/translation/models";

const LEGACY_FEED_STORAGE_KEY = "preddit:feed:v1";
type LoadState = "idle" | "loading" | "error";
type RefreshError = { code: RefreshErrorCode; message: string };

const formatRefreshTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

function FeedSkeleton() {
  return (
    <section className="feed-skeleton" aria-busy="true" aria-label="正在读取本地内容">
      <div className="skeleton-plane" />
      <div className="skeleton-row">
        <div className="skeleton-line is-meta" />
        <div className="skeleton-line is-title" />
        <div className="skeleton-line" />
        <div className="skeleton-line is-short" />
      </div>
      <div className="skeleton-row">
        <div className="skeleton-line is-meta" />
        <div className="skeleton-line is-title" />
        <div className="skeleton-line" />
        <div className="skeleton-line is-short" />
      </div>
    </section>
  );
}

export function FeedApp({
  initialCategory = "all",
}: {
  initialCategory?: FeedCategory;
}) {
  const hydrated = useHydrated();
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [error, setError] = useState<RefreshError | null>(null);
  const [storageError, setStorageError] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [category, setCategory] = useState<FeedCategory>(initialCategory);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [activePost, setActivePost] = useState<FeedItem | null>(null);
  const [volatileFeed, setVolatileFeed] = useState<FeedResponse | null>(null);
  const [refreshStage, setRefreshStage] = useState<RefreshStage | null>(null);
  const [wordmarkFlash, setWordmarkFlash] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const favoritesTriggerRef = useRef<HTMLButtonElement>(null);
  const returnToFavoritesRef = useRef(false);
  const wordmarkFlashTimer = useRef<number | null>(null);
  const wordmarkPausedRef = useRef(false);
  const wordmarkSheenRef = useRef<HTMLSpanElement>(null);
  const favorites = useFavorites();
  const closeFavorites = useCallback(() => setFavoritesOpen(false), []);
  const finishWordmarkFlash = useCallback(() => {
    setWordmarkFlash(false);
    if (wordmarkFlashTimer.current !== null) {
      window.clearTimeout(wordmarkFlashTimer.current);
      wordmarkFlashTimer.current = null;
    }
  }, []);
  const flashWordmark = useCallback(() => {
    setWordmarkFlash(true);
    if (wordmarkFlashTimer.current !== null) {
      window.clearTimeout(wordmarkFlashTimer.current);
    }
    const arm = (delay: number) => {
      wordmarkFlashTimer.current = window.setTimeout(() => {
        if (wordmarkPausedRef.current) {
          arm(400);
          return;
        }
        finishWordmarkFlash();
      }, delay);
    };
    arm(1600);
  }, [finishWordmarkFlash]);

  useEffect(() => {
    const sheen = wordmarkSheenRef.current;
    if (!sheen) return;
    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.animationName === "wordmark-sheen-flash") {
        finishWordmarkFlash();
      }
    };
    sheen.addEventListener("animationend", onAnimationEnd);
    return () => sheen.removeEventListener("animationend", onAnimationEnd);
  }, [finishWordmarkFlash]);

  useEffect(
    () => () => {
      if (wordmarkFlashTimer.current !== null) {
        window.clearTimeout(wordmarkFlashTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    const update = () => setPageHidden(document.visibilityState === "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const feedSnapshot = useLocalStorage(FEED_STORAGE_KEY);
  const storedAccessCode = useLocalStorage(ACCESS_CODE_STORAGE_KEY);
  const storedModel = useLocalStorage(MODEL_STORAGE_KEY);
  const persistedFeed = useMemo(
    () => parseFeedSnapshot(feedSnapshot),
    [feedSnapshot],
  );
  const feed = useMemo(() => {
    if (!volatileFeed) return persistedFeed;
    if (!persistedFeed) return volatileFeed;
    return persistedFeed.refreshedAt >= volatileFeed.refreshedAt
      ? persistedFeed
      : volatileFeed;
  }, [persistedFeed, volatileFeed]);
  const selectedModel = isSupportedModel(storedModel) ? storedModel : null;
  const currentModel = selectedModel ?? feed?.model ?? DEFAULT_DASHSCOPE_MODEL;
  const selectModel = useCallback((model: string) => {
    try {
      localStorage.setItem(MODEL_STORAGE_KEY, model);
      notifyStorageChange(MODEL_STORAGE_KEY);
    } catch {
      setStorageError("无法在此设备保存模型选择");
    }
  }, []);

  useEffect(() => {
    if (feedSnapshot) return;

    // Try legacy localStorage first
    try {
      const legacy = localStorage.getItem(LEGACY_FEED_STORAGE_KEY);
      if (legacy) {
        const parsed: unknown = JSON.parse(legacy);
        if (isFeedResponse(parsed)) {
          const result = writeFeedToBrowser(parsed);
          if (result.ok) localStorage.removeItem(LEGACY_FEED_STORAGE_KEY);
          return;
        }
      }
    } catch {
      // Invalid or unavailable legacy storage is ignored.
    }

    // Fall back to IndexedDB when localStorage has no feed
    readFeedFromIDB().then((idbFeed) => {
      if (idbFeed && !volatileFeed) setVolatileFeed(idbFeed);
    });
  }, [feedSnapshot, volatileFeed]);

  const refresh = async () => {
    const effectiveAccessCode = accessCode || storedAccessCode || "";
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (effectiveAccessCode) {
      headers["X-Preddit-Access-Code"] = effectiveAccessCode;
    }
    setLoadState("loading");
    setError(null);
    setStorageError("");
    setRefreshStage("collecting");
    setModelMenuOpen(false);

    try {
      const seenIds = readSeenPostIdsFromBrowser();
      // Read cached translations using the current feed's cache version
      // (server recomputes the authoritative version and filters accordingly).
      const allCachedEntries = readTranslationCacheFromBrowser(
        feed?.translationCacheVersion ?? "",
      );
      const cachedKeywords: CachedKeywords | null =
        feed?.keywords?.length && feed.feedSignature && feed.keywordCacheVersion
          ? {
              feedSignature: feed.feedSignature,
              cacheVersion: feed.keywordCacheVersion,
              keywords: feed.keywords,
            }
          : null;

      setRefreshStage("translating");

      const response = await fetch("/api/refresh", {
        method: "POST",
        body: JSON.stringify({
          seenIds,
          cachedTranslations: allCachedEntries,
          cachedKeywords,
          ...(selectedModel ? { model: selectedModel } : {}),
        }),
        headers,
      });
      const result = (await response.json().catch(() => null)) as
        | FeedResponse
        | { error?: string; code?: RefreshErrorCode }
        | null;
      if (!response.ok) {
        if (response.status === 401) setShowAccessCode(true);
        setError({
          code: (result as { code?: RefreshErrorCode })?.code ?? "REFRESH_FAILED",
          message: (result as { error?: string })?.error ?? "刷新失败，请稍后再试",
        });
        setLoadState("error");
        setRefreshStage(null);
        return;
      }

      if (!isFeedResponse(result)) {
        throw new Error("服务返回了无法识别的内容");
      }

      setVolatileFeed(result);
      if (
        typeof result.model === "string" &&
        storedModel &&
        storedModel !== result.model
      ) {
        try {
          localStorage.setItem(MODEL_STORAGE_KEY, result.model);
          notifyStorageChange(MODEL_STORAGE_KEY);
        } catch {
          // The server-chosen model still applies to this response.
        }
      }
      const currentCache = readTranslationCacheFromBrowser(
        result.translationCacheVersion ?? "",
      );
      const writeResult = writeFeedToBrowser(result);
      writeFeedToIDB(result).catch(() => {});
      const cacheWriteResult = writeTranslationCacheToBrowser(result, currentCache);
      const seenWriteResult = writeSeenPostIdsToBrowser(
        result.items.map((item) => item.id),
      );
      const storageMessages: string[] = [];
      if (!writeResult.ok) {
        storageMessages.push(
          writeResult.reason === "quota"
            ? "设备存储空间不足，本次内容仅保留到当前页面"
            : "无法在此设备保存本次内容",
        );
      }
      if (!cacheWriteResult.ok || !seenWriteResult.ok) {
        storageMessages.push("本地缓存未完整保存，下次可能需要重新翻译部分内容");
      }
      if (storageMessages.length > 0) setStorageError(storageMessages.join("；"));
      if (effectiveAccessCode) {
        try {
          localStorage.setItem(ACCESS_CODE_STORAGE_KEY, effectiveAccessCode);
          notifyStorageChange(ACCESS_CODE_STORAGE_KEY);
        } catch {
          setStorageError((current) =>
            [current, "内容已刷新，但无法在此设备保存访问码"]
              .filter(Boolean)
              .join("；"),
          );
        }
      }
      setRefreshStage(null);
      setLoadState("idle");
      flashWordmark();
    } catch (caught) {
      setError({
        code: "REFRESH_FAILED",
        message: caught instanceof Error ? caught.message : "刷新失败",
      });
      setRefreshStage(null);
      setLoadState("error");
    }
  };

  const filteredItems = useMemo(
    () =>
      feed?.items.filter(
        (item) => category === "all" || item.translation?.category === category,
      ) ?? [],
    [category, feed],
  );

  const findLocalPost = useCallback(
    (id: string) =>
      feed?.items.find((item) => item.id === id) ??
      favorites.find((favorite) => favorite.item.id === id)?.item ??
      null,
    [favorites, feed],
  );

  const openPost = useCallback((item: FeedItem, fromFavorites = false) => {
    returnToFavoritesRef.current = fromFavorites;
    setFavoritesOpen(false);
    setActivePost(item);
    window.history.pushState(
      { ...(window.history.state ?? {}), predditPostId: item.id },
      "",
      `/post/${encodeURIComponent(item.id)}`,
    );
  }, []);

  const openFavoritePost = useCallback(
    (item: FeedItem) => openPost(item, true),
    [openPost],
  );

  const closeActivePost = useCallback(() => {
    if (activePost) window.history.back();
  }, [activePost]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const postId =
        typeof event.state?.predditPostId === "string"
          ? event.state.predditPostId
          : null;
      setActivePost(postId ? findLocalPost(postId) : null);
      setCategory(parseCategorySearch(window.location.search));
      if (!postId && returnToFavoritesRef.current) {
        returnToFavoritesRef.current = false;
        setFavoritesOpen(true);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [findLocalPost]);

  const changeCategory = useCallback((nextCategory: FeedCategory) => {
    setCategory(nextCategory);
    try {
      window.history.replaceState(
        { ...(window.history.state ?? {}), predditCategory: nextCategory },
        "",
        feedCategoryHref(nextCategory),
      );
    } catch {
      // The URL mirror is best-effort; the in-memory filter still applies.
    }
  }, []);

  const wordmarkMode =
    refreshStage !== null ? "scanning" : wordmarkFlash ? "done" : "idle";
  const wordmarkPaused = pageHidden || activePost !== null || favoritesOpen;

  useEffect(() => {
    wordmarkPausedRef.current = wordmarkPaused;
  }, [wordmarkPaused]);

  return (
    <>
      <main className="feed-shell" inert={activePost !== null}>
      <header className="feed-header">
        <div className="feed-brand">
          <h1
            className="wordmark"
            data-motion={wordmarkMode}
            data-paused={wordmarkPaused ? "true" : undefined}
          >
            preddit
            <span
              ref={wordmarkSheenRef}
              className="wordmark-sheen"
              aria-hidden="true"
            >
              preddit
            </span>
          </h1>
          <ModelSelector
            currentModel={currentModel}
            onSelect={selectModel}
            open={modelMenuOpen}
            onOpenChange={setModelMenuOpen}
            refreshStage={refreshStage}
            flash={wordmarkFlash}
            paused={wordmarkPaused}
          />
        </div>

        <div className="header-actions">
          {feed ? (
            <time className="refresh-time" dateTime={feed.refreshedAt}>
              <span className="refresh-time-prefix">上次 </span>
              {formatRefreshTime(feed.refreshedAt)}
            </time>
          ) : null}
          <button
            type="button"
            className="refresh-button"
            aria-label={loadState === "error" ? "重试" : "刷新内容"}
            title={loadState === "error" ? "重试" : "刷新内容"}
            disabled={loadState === "loading"}
            onClick={refresh}
          >
            <RefreshCw
              size={18}
              strokeWidth={1.9}
              className={loadState === "loading" ? "is-spinning" : undefined}
            />
          </button>
          <button
            ref={favoritesTriggerRef}
            type="button"
            className="favorites-trigger"
            aria-label={`打开收藏库，${favorites.length} 篇`}
            title="打开收藏库"
            aria-haspopup="dialog"
            aria-expanded={favoritesOpen}
            onClick={() => setFavoritesOpen(true)}
          >
            <Star size={18} strokeWidth={1.9} aria-hidden="true" />
            {favorites.length > 0 ? (
              <span className="favorites-count">{favorites.length}</span>
            ) : null}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="设置访问码"
            title="设置访问码"
            onClick={() => {
              setAccessCode(storedAccessCode ?? "");
              setShowAccessCode((current) => !current);
            }}
          >
            <LockKeyhole size={18} strokeWidth={1.8} />
          </button>
        </div>
      </header>

      {showAccessCode ? (
        <form
          className="access-code-form"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              localStorage.setItem(ACCESS_CODE_STORAGE_KEY, accessCode);
              notifyStorageChange(ACCESS_CODE_STORAGE_KEY);
              setShowAccessCode(false);
              void refresh();
            } catch {
              setStorageError("无法在此设备保存访问码");
            }
          }}
        >
          <label htmlFor="access-code">访问码</label>
          <input
            id="access-code"
            type="password"
            value={accessCode}
            onChange={(event) => setAccessCode(event.target.value)}
            autoComplete="current-password"
          />
          <button type="submit">确认</button>
        </form>
      ) : null}

      {error ? (
        <RefreshStatus
          code={error.code}
          message={error.message}
          cachedAt={feed?.refreshedAt}
          itemCount={feed?.items.length}
          onDismiss={() => setError(null)}
        />
      ) : null}

      {storageError ? (
        <div role="alert" className="storage-alert">
          {storageError}
          <button
            type="button"
            className="storage-alert-dismiss"
            aria-label="关闭"
            onClick={() => setStorageError("")}
          >
            ×
          </button>
        </div>
      ) : null}

      {!hydrated ? (
        <FeedSkeleton />
      ) : (
        <>
          {feed ? (
            <KeywordHeat
              keywords={feed.keywords}
              items={feed.items}
            />
          ) : null}

          {feed?.stats ? (
            <p className="feed-intelligence-meta" aria-label="本轮信息状态">
              <strong>{feed.stats.newItems} 新发现</strong>
              <span>{feed.stats.continuingItems} 持续跟踪</span>
            </p>
          ) : null}

          {loadState === "loading" && refreshStage && feed ? (
            <p className="translation-notice" role="status">
              {refreshStage === "collecting" ? "正在采集信息源…" : "正在翻译与提炼关键词…"}
            </p>
          ) : null}

          {feed ? (
            <section aria-label="外部创业情报">
              {feed.translationStatus === "not_configured" ? (
                <p className="translation-notice">翻译服务尚未配置，当前显示原文</p>
              ) : null}
              <CategoryFilter
                items={feed.items}
                value={category}
                onChange={changeCategory}
              />
              <PostList items={filteredItems} onOpenPost={openPost} />
              {filteredItems.length === 0 ? (
                <p className="filter-empty">此分类暂无内容</p>
              ) : null}
            </section>
          ) : loadState === "loading" && refreshStage ? (
            <RefreshStageIndicator stage={refreshStage} />
          ) : loadState === "loading" ? (
            <div className="feed-empty" role="status">正在刷新</div>
          ) : (
            <div className="feed-empty">还没有内容，点击刷新开始</div>
          )}
        </>
      )}

      <FavoritesSheet
        favorites={favorites}
        open={favoritesOpen}
        onClose={closeFavorites}
        onOpenPost={openFavoritePost}
        triggerRef={favoritesTriggerRef}
      />
      </main>
      {activePost ? (
        <PostDetail
          id={activePost.id}
          initialItem={activePost}
          onClose={closeActivePost}
          overlay
        />
      ) : null}
    </>
  );
}
