import type { FeedSource, RedditFeedResult, RedditPost } from "../reddit/types";
import { contentSources } from "../reddit/types";
import { isRedditPost } from "../reddit/validation";
import { signalLevels, translationCategories } from "../translation/types";
import type { CachedBriefing, TranslationCacheEntry } from "./cache-protocol";

export interface RefreshCollection {
  fetchedAt: string;
  source: FeedSource;
  posts: RedditPost[];
  feedSignature: string;
  translationCacheVersion: string;
  collectionToken: string | null;
}

export interface CollectedFeedResponse extends RefreshCollection {
  candidateCount: number;
  sourceStatus: Array<{
    source: RedditPost["source"];
    received: number;
    selected: number;
    available: boolean;
  }>;
}

export interface CollectedRefreshRequest {
  collection: RefreshCollection;
  cachedTranslations: TranslationCacheEntry[];
  cachedBriefing: CachedBriefing | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasString = (value: Record<string, unknown>, key: string): boolean =>
  typeof value[key] === "string";

const isSource = (value: unknown): value is FeedSource =>
  value === "mixed" ||
  (typeof value === "string" &&
    contentSources.includes(value as (typeof contentSources)[number]));

const isTranslation = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  return (
    hasString(value, "redditId") &&
    hasString(value, "titleZh") &&
    hasString(value, "bodyZh") &&
    hasString(value, "summaryZh") &&
    hasString(value, "ideaSignalZh") &&
    hasString(value, "evidenceZh") &&
    typeof value.signalLevel === "string" &&
    signalLevels.includes(value.signalLevel as (typeof signalLevels)[number]) &&
    typeof value.category === "string" &&
    translationCategories.includes(
      value.category as (typeof translationCategories)[number],
    )
  );
};

const isCacheEntry = (value: unknown): value is TranslationCacheEntry =>
  isRecord(value) &&
  hasString(value, "postId") &&
  hasString(value, "fingerprint") &&
  hasString(value, "cacheVersion") &&
  hasString(value, "cachedAt") &&
  hasString(value, "lastUsedAt") &&
  isTranslation(value.translation);

const isBriefing = (value: unknown): value is CachedBriefing =>
  isRecord(value) &&
  hasString(value, "feedSignature") &&
  hasString(value, "cacheVersion") &&
  isRecord(value.briefing) &&
  hasString(value.briefing, "titleZh") &&
  hasString(value.briefing, "summaryZh");

export const asRedditFeedResult = (collection: RefreshCollection): RedditFeedResult => ({
  fetchedAt: collection.fetchedAt,
  source: collection.source,
  posts: collection.posts,
});

export const parseCollectedFeedResponse = (
  value: unknown,
): CollectedFeedResponse | null => {
  if (
    !isRecord(value) ||
    !Array.isArray(value.posts) ||
    value.posts.length > 25 ||
    !isSource(value.source)
  ) {
    return null;
  }
  if (
    !hasString(value, "fetchedAt") ||
    !hasString(value, "feedSignature") ||
    !hasString(value, "translationCacheVersion") ||
    (value.collectionToken !== null && typeof value.collectionToken !== "string") ||
    !Array.isArray(value.sourceStatus) ||
    typeof value.candidateCount !== "number" ||
    !value.posts.every(isRedditPost)
  ) {
    return null;
  }
  if (
    !value.sourceStatus.every(
      (status) =>
        isRecord(status) &&
        typeof status.source === "string" &&
        contentSources.includes(
          status.source as (typeof contentSources)[number],
        ) &&
        typeof status.received === "number" &&
        typeof status.selected === "number" &&
        typeof status.available === "boolean",
    )
  ) {
    return null;
  }
  return value as unknown as CollectedFeedResponse;
};

export const parseCollectedRefreshRequest = (
  value: unknown,
): CollectedRefreshRequest | null => {
  if (!isRecord(value) || !isRecord(value.collection)) return null;
  const collection = value.collection;
  if (
    !hasString(collection, "fetchedAt") ||
    !isSource(collection.source) ||
    !Array.isArray(collection.posts) ||
    collection.posts.length > 25 ||
    !collection.posts.every(isRedditPost) ||
    !hasString(collection, "feedSignature") ||
    !hasString(collection, "translationCacheVersion") ||
    (collection.collectionToken !== null &&
      typeof collection.collectionToken !== "string") ||
    !Array.isArray(value.cachedTranslations) ||
    value.cachedTranslations.length > 25 ||
    !value.cachedTranslations.every(isCacheEntry) ||
    (value.cachedBriefing !== null && !isBriefing(value.cachedBriefing))
  ) {
    return null;
  }
  return {
    collection: collection as unknown as RefreshCollection,
    cachedTranslations: value.cachedTranslations as TranslationCacheEntry[],
    cachedBriefing: value.cachedBriefing as CachedBriefing | null,
  };
};
