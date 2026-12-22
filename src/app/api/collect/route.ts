import { NextResponse } from "next/server";

import { matchesAccessCode } from "@/lib/auth/access-code";
import { feedFingerprint, translationCacheVersion } from "@/lib/feed/cache-protocol";
import { createCollectionToken } from "@/lib/feed/collection-token";
import {
  collectPosts,
  SourceCollectionError,
  type SourceProviderConfig,
} from "@/lib/feed/collection";
import type { RedditPostSource } from "@/lib/reddit/types";
import { enrichSelectedPosts } from "@/lib/enrichment/external-page";
import { GitHubProvider } from "@/lib/github/provider";
import { HackerNewsProvider } from "@/lib/hacker-news/provider";
import { ProductHuntProvider } from "@/lib/product-hunt/provider";
import { TechCrunchProvider } from "@/lib/techcrunch/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type CollectErrorCode =
  | "INVALID_ACCESS_CODE"
  | "ACCESS_CODE_NOT_CONFIGURED"
  | "SOURCES_UNAVAILABLE"
  | "COLLECT_FAILED";

const MAX_SEEN_IDS = 400;

const errorResponse = (
  error: string,
  code: CollectErrorCode,
  status: number,
) => NextResponse.json({ error, code }, { status });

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
    return errorResponse("服务尚未配置访问码", "ACCESS_CODE_NOT_CONFIGURED", 503);
  }

  const seenIds = parseSeenIds(await request.json().catch(() => null));
  try {
    const collected = await collectPosts(providers(), seenIds);
    const posts = await enrichSelectedPosts(collected.posts);
    const feedSignature = feedFingerprint(posts);
    const collection = {
      fetchedAt: collected.fetchedAt,
      source: collected.source,
      posts,
      feedSignature,
      translationCacheVersion: translationCacheVersion(process.env.DASHSCOPE_MODEL),
    };
    return NextResponse.json({
      ...collection,
      collectionToken: createCollectionToken(collection),
      candidateCount: collected.candidateCount,
      sourceStatus: collected.sourceStatus,
    });
  } catch (error) {
    if (error instanceof SourceCollectionError) {
      return errorResponse("信息源暂时不可用", "SOURCES_UNAVAILABLE", error.status);
    }
    console.error("Collection failed", error);
    return errorResponse("采集失败", "COLLECT_FAILED", 500);
  }
}
