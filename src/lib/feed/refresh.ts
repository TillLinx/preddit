import { dedupePosts } from "../posts/dedupe";
import type { FeedSource, RedditFeedResult, RedditPost, RedditProvider } from "../reddit/types";
import type {
  FeedKeyword,
  PostTranslation,
  Translator,
} from "../translation/types";
import {
  DEFAULT_DASHSCOPE_MODEL,
  feedFingerprint,
  keywordCacheVersion,
  reusableTranslationsForPosts,
  translationCacheVersion,
  type CachedKeywords,
  type TranslationCacheEntry,
} from "./cache-protocol";

export type TranslationStatus = "translated" | "not_configured";

export interface FeedRefreshStats {
  total: number;
  newItems: number;
  continuingItems: number;
  cacheHits: number;
  translatedItems: number;
  sourceCounts: Partial<Record<RedditPost["source"], number>>;
}

export interface FeedItem extends RedditPost {
  translation: PostTranslation | null;
}

export interface FeedResponse {
  refreshedAt: string;
  fetchedAt: string;
  source: FeedSource;
  translationStatus: TranslationStatus;
  keywords?: FeedKeyword[] | null;
  keywordCacheVersion?: string;
  items: FeedItem[];
  feedSignature?: string;
  translationCacheVersion?: string;
  model?: string;
  stats?: FeedRefreshStats;
}

const feedSource = (feed: RedditFeedResult, posts: RedditPost[]): FeedSource =>
  feed.source ??
  (new Set(posts.map((post) => post.source)).size > 1
    ? "mixed"
    : posts.some((post) => post.source === "hackernews")
      ? "hackernews"
      : posts[0]?.source ?? "rss");

const sourceCounts = (
  posts: RedditPost[],
): FeedRefreshStats["sourceCounts"] =>
  posts.reduce<FeedRefreshStats["sourceCounts"]>((counts, post) => {
    counts[post.source] = (counts[post.source] ?? 0) + 1;
    return counts;
  }, {});

const legacyReusableTranslations = (
  posts: RedditPost[],
  previousFeed: FeedResponse | null,
): PostTranslation[] => {
  const previousItemsById = new Map(
    (previousFeed?.items ?? []).map((item) => [item.id, item]),
  );
  const reusable: PostTranslation[] = [];
  for (const post of posts) {
    const previous = previousItemsById.get(post.id);
    const translation = previous?.translation;
    const unchanged =
      translation !== null &&
      translation !== undefined &&
      previous !== undefined &&
      previous.source === post.source &&
      previous.subreddit === post.subreddit &&
      previous.title === post.title &&
      previous.body === post.body &&
      previous.updatedAt === post.updatedAt &&
      translation.redditId === post.id;
    if (unchanged) reusable.push(translation);
  }
  return reusable;
};

const enrichPosts = async (
  feed: RedditFeedResult,
  translator: Translator | null,
  reusableTranslations: PostTranslation[],
  cachedKeywords: CachedKeywords | null,
  cacheVersion: string,
  keywordVersion: string,
  model: string,
): Promise<FeedResponse> => {
  const posts = dedupePosts(feed.posts);
  const signature = feedFingerprint(posts);
  const reusableById = new Map(
    reusableTranslations
      .filter((translation) => posts.some((post) => post.id === translation.redditId))
      .map((translation) => [translation.redditId, translation]),
  );
  const orderedReusable = posts.flatMap((post) => {
    const translation = reusableById.get(post.id);
    return translation ? [translation] : [];
  });
  const canReuseCompleteResult =
    translator !== null &&
    cachedKeywords?.cacheVersion === keywordVersion &&
    cachedKeywords.feedSignature === signature &&
    orderedReusable.length === posts.length;
  const translationResult =
    canReuseCompleteResult && cachedKeywords
      ? { keywords: cachedKeywords.keywords, translations: orderedReusable }
      : translator
        ? await translator.translate(posts, orderedReusable)
        : null;
  const translationsById = new Map(
    (translationResult?.translations ?? []).map((translation) => [
      translation.redditId,
      translation,
    ]),
  );
  const cacheHits = orderedReusable.length;
  const stats: FeedRefreshStats = {
    total: posts.length,
    newItems: posts.filter((post) => post.isNew).length,
    continuingItems: posts.filter((post) => !post.isNew).length,
    cacheHits,
    translatedItems: translator ? posts.length - cacheHits : 0,
    sourceCounts: sourceCounts(posts),
  };

  return {
    refreshedAt: new Date().toISOString(),
    fetchedAt: feed.fetchedAt,
    source: feedSource(feed, posts),
    translationStatus: translator ? "translated" : "not_configured",
    keywords: translationResult?.keywords ?? null,
    keywordCacheVersion: keywordVersion,
    items: posts.map((post) => ({
      ...post,
      translation: translationsById.get(post.id) ?? null,
    })),
    feedSignature: signature,
    translationCacheVersion: cacheVersion,
    model,
    stats,
  };
};

export const refreshCollectedFeed = async (
  feed: RedditFeedResult,
  translator: Translator | null,
  cacheEntries: TranslationCacheEntry[] = [],
  cachedKeywords: CachedKeywords | null = null,
  model?: string,
): Promise<FeedResponse> => {
  const posts = dedupePosts(feed.posts);
  const cacheVersion = translationCacheVersion(model);
  const keywordVersion = keywordCacheVersion(model);
  const reusable = reusableTranslationsForPosts(posts, cacheEntries, cacheVersion);
  return enrichPosts(
    { ...feed, posts },
    translator,
    reusable,
    cachedKeywords,
    cacheVersion,
    keywordVersion,
    model || DEFAULT_DASHSCOPE_MODEL,
  );
};

export const refreshFeed = async (
  provider: RedditProvider,
  translator: Translator | null,
  previousFeed: FeedResponse | null = null,
  model?: string,
): Promise<FeedResponse> => {
  const feed = await provider.fetchPosts();
  const posts = dedupePosts(feed.posts);
  const cacheVersion = translationCacheVersion(model);
  const keywordVersion = keywordCacheVersion(model);
  const reusable =
    previousFeed?.translationCacheVersion === cacheVersion
      ? legacyReusableTranslations(posts, previousFeed)
      : [];
  const signature = feedFingerprint(posts);
  const cachedKeywords =
    previousFeed?.keywords?.length &&
    previousFeed.keywordCacheVersion === keywordVersion &&
    previousFeed.feedSignature === signature
      ? {
          feedSignature: signature,
          cacheVersion: keywordVersion,
          keywords: previousFeed.keywords,
        }
      : null;
  return enrichPosts(
    { ...feed, posts },
    translator,
    reusable,
    cachedKeywords,
    cacheVersion,
    keywordVersion,
    model || DEFAULT_DASHSCOPE_MODEL,
  );
};
