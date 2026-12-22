import { NextResponse } from "next/server";

import { matchesAccessCode } from "@/lib/auth/access-code";
import {
  feedFingerprint,
  translationCacheVersion,
} from "@/lib/feed/cache-protocol";
import { verifiesCollectionToken } from "@/lib/feed/collection-token";
import {
  collectPosts,
  SourceCollectionError,
  type SourceProviderConfig,
} from "@/lib/feed/collection";
import { refreshCollectedFeed, refreshFeed } from "@/lib/feed/refresh";
import {
  asRedditFeedResult,
  parseCollectedRefreshRequest,
} from "@/lib/feed/refresh-request";
import type { CachedBriefing } from "@/lib/feed/cache-protocol";
import type { TranslationCacheEntry } from "@/lib/feed/cache-protocol";
import { parseTranslationCache } from "@/lib/feed/translation-cache";
import { enrichSelectedPosts } from "@/lib/enrichment/external-page";
import { GitHubProvider } from "@/lib/github/provider";
import {
  HackerNewsError,
  HackerNewsProvider,
} from "@/lib/hacker-news/provider";
import { ProductHuntProvider } from "@/lib/product-hunt/provider";
import { TechCrunchProvider } from "@/lib/techcrunch/provider";
import type { RedditPostSource } from "@/lib/reddit/types";
import { DashScopeError, DashScopeTranslator } from "@/lib/translation/dashscope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 240;

type RefreshErrorCode =
  | "INVALID_ACCESS_CODE"
  | "ACCESS_CODE_NOT_CONFIGURED"
  | "INVALID_COLLECTION"
  | "SOURCES_UNAVAILABLE"
  | "HACKER_NEWS_UNAVAILABLE"
  | "TRANSLATION_FAILED"
  | "REFRESH_FAILED";

const errorResponse = (
  error: string,
  code: RefreshErrorCode,
  status: number,
) => NextResponse.json({ error, code }, { status });

const upstreamStatus = (status: number | undefined, fallback: number): number =>
  status && status >= 400 && status <= 599 ? status : fallback;

const MAX_SEEN_IDS = 400;

const parseSeenIds = (value: unknown): string[] => {
  if (
    typeof value !== "object" ||
    value === null ||
    !Array.isArray((value as { seenIds?: unknown }).seenIds)
  ) {
    return [];
  }
  const ids = (value as { seenIds: unknown[] }).seenIds;
  return Array.from(
    new Set(
      ids.filter(
        (id): id is string =>
          typeof id === "string" && id.length > 0 && id.length <= 128,
      ),
    ),
  ).slice(0, MAX_SEEN_IDS);
};

const providers = (): SourceProviderConfig[] => {
  const active: SourceProviderConfig[] = [
    { source: "hackernews", provider: new HackerNewsProvider() },
    { source: "techcrunch", provider: new TechCrunchProvider() },
    {
      source: "github",
      provider: new GitHubProvider(process.env.GITHUB_TOKEN),
    },
  ];
  if (process.env.PRODUCT_HUNT_TOKEN) {
    active.push({
      source: "producthunt" as RedditPostSource,
      provider: new ProductHuntProvider(process.env.PRODUCT_HUNT_TOKEN),
    });
  }
  return active;
};

export async function POST(request: Request) {
  const accessCode = process.env.PREDDIT_ACCESS_CODE;
  if (
    accessCode &&
    !matchesAccessCode(
      request.headers.get("X-Preddit-Access-Code") ?? "",
      accessCode,
    )
  ) {
    return errorResponse("访问码无效", "INVALID_ACCESS_CODE", 401);
  }

  if (process.env.NODE_ENV === "production" && !accessCode) {
    return errorResponse(
      "服务尚未配置访问码",
      "ACCESS_CODE_NOT_CONFIGURED",
      503,
    );
  }

  const body = await request.json().catch(() => null);
  const translator = process.env.DASHSCOPE_API_KEY
    ? new DashScopeTranslator({
        apiKey: process.env.DASHSCOPE_API_KEY,
        model: process.env.DASHSCOPE_MODEL,
      })
    : null;

  // ── Merged single-request path: client sends seenIds + cache ──────────
  const seenIds = parseSeenIds(body);
  if (seenIds.length > 0 || (body && typeof body === "object" && "seenIds" in body)) {
    const cachedTranslations = Array.isArray(
      (body as { cachedTranslations?: unknown }).cachedTranslations,
    )
      ? ((body as { cachedTranslations: unknown[] }).cachedTranslations.filter(
          (entry): entry is TranslationCacheEntry =>
            typeof entry === "object" &&
            entry !== null &&
            typeof (entry as TranslationCacheEntry).postId === "string",
        ).slice(0, 200))
      : [];
    const rawBriefing = (body as { cachedBriefing?: unknown }).cachedBriefing;
    const cachedBriefing: CachedBriefing | null =
      typeof rawBriefing === "object" &&
      rawBriefing !== null &&
      typeof (rawBriefing as CachedBriefing).feedSignature === "string"
        ? (rawBriefing as CachedBriefing)
        : null;

    try {
      const collected = await collectPosts(providers(), seenIds);
      const posts = await enrichSelectedPosts(collected.posts);
      const cacheVersion = translationCacheVersion(process.env.DASHSCOPE_MODEL);
      const signature = feedFingerprint(posts);
      const effectiveBriefing =
        cachedBriefing?.cacheVersion === cacheVersion &&
        cachedBriefing.feedSignature === signature
          ? cachedBriefing
          : null;

      const result = await refreshCollectedFeed(
        { fetchedAt: collected.fetchedAt, source: collected.source, posts },
        translator,
        cachedTranslations,
        effectiveBriefing,
        process.env.DASHSCOPE_MODEL,
      );
      return NextResponse.json(result);
    } catch (error) {
      if (error instanceof SourceCollectionError) {
        return errorResponse("信息源暂时不可用", "SOURCES_UNAVAILABLE", 502);
      }
      if (error instanceof DashScopeError) {
        return errorResponse(
          "翻译服务暂时不可用",
          "TRANSLATION_FAILED",
          upstreamStatus(error.status, error.code === "timeout" ? 504 : 502),
        );
      }
      console.error("Merged refresh failed", error);
      return errorResponse("刷新失败", "REFRESH_FAILED", 500);
    }
  }

  // ── Legacy two-request path (unchanged) ────────────────────────────────
  try {
    const collectedRequest = parseCollectedRefreshRequest(body);
    if (collectedRequest) {
      if (!verifiesCollectionToken(collectedRequest.collection)) {
        return errorResponse(
          "采集结果已失效，请重新刷新",
          "INVALID_COLLECTION",
          409,
        );
      }
      return NextResponse.json(
        await refreshCollectedFeed(
          asRedditFeedResult(collectedRequest.collection),
          translator,
          collectedRequest.cachedTranslations,
          collectedRequest.cachedBriefing,
          process.env.DASHSCOPE_MODEL,
        ),
      );
    }

    if (
      typeof body === "object" &&
      body !== null &&
      "collection" in body
    ) {
      return errorResponse(
        "采集结果无效，请重新刷新",
        "INVALID_COLLECTION",
        400,
      );
    }

    const provider = new HackerNewsProvider();
    const previousFeed = parseTranslationCache(body);
    return NextResponse.json(
      await refreshFeed(
        provider,
        translator,
        previousFeed,
        process.env.DASHSCOPE_MODEL,
      ),
    );
  } catch (error) {
    if (error instanceof DashScopeError) {
      console.warn("Translation refresh failed", {
        code: error.code,
        message: error.message,
        status: error.status,
        apiCode: error.apiCode,
      });
      return errorResponse(
        "翻译服务暂时不可用",
        "TRANSLATION_FAILED",
        upstreamStatus(error.status, error.code === "timeout" ? 504 : 502),
      );
    }

    if (error instanceof HackerNewsError) {
      return errorResponse(
        "Hacker News 暂时不可用",
        "HACKER_NEWS_UNAVAILABLE",
        upstreamStatus(error.status, 502),
      );
    }

    console.error("Refresh failed", error);
    return errorResponse("刷新失败", "REFRESH_FAILED", 500);
  }
}
