import type { FeedResponse } from "../feed/refresh";
import {
  postFingerprint,
  type TranslationCacheEntry,
} from "../feed/cache-protocol";
import type { RedditPost } from "../reddit/types";
import { signalLevels, translationCategories } from "../translation/types";
import {
  getBrowserStorage,
  storageWriteFailure,
  type StorageLike,
  type StorageWriteResult,
} from "./storage";

export const TRANSLATION_CACHE_STORAGE_KEY = "preddit:translations:v1";
export const SEEN_POSTS_STORAGE_KEY = "preddit:seen-posts:v1";
export const MAX_TRANSLATION_CACHE_ENTRIES = 180;
export const MAX_SEEN_POSTS = 400;
export const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;

interface SeenPost {
  id: string;
  lastSeenAt: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasString = (value: Record<string, unknown>, key: string): boolean =>
  typeof value[key] === "string";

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

const isCacheEntry = (value: unknown): value is TranslationCacheEntry => {
  if (!isRecord(value)) return false;
  return (
    hasString(value, "postId") &&
    hasString(value, "fingerprint") &&
    hasString(value, "cacheVersion") &&
    hasString(value, "cachedAt") &&
    hasString(value, "lastUsedAt") &&
    isTranslation(value.translation)
  );
};

const isSeenPost = (value: unknown): value is SeenPost =>
  isRecord(value) && hasString(value, "id") && hasString(value, "lastSeenAt");

const parse = (storage: StorageLike, key: string): unknown => {
  try {
    const serialized = storage.getItem(key);
    return serialized ? JSON.parse(serialized) : null;
  } catch {
    return null;
  }
};

const validDate = (value: string, now: number): boolean => {
  const timestamp = Date.parse(value);
  return !Number.isNaN(timestamp) && timestamp <= now && now - timestamp <= CACHE_MAX_AGE_MS;
};

export const readTranslationCache = (
  storage: StorageLike,
  cacheVersion: string,
  now = new Date(),
): TranslationCacheEntry[] => {
  const parsed = parse(storage, TRANSLATION_CACHE_STORAGE_KEY);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  return parsed
    .filter(isCacheEntry)
    .filter(
      (entry) =>
        entry.cacheVersion === cacheVersion &&
        entry.translation.redditId === entry.postId &&
        validDate(entry.lastUsedAt, now.getTime()) &&
        !seen.has(entry.postId) &&
        Boolean(seen.add(entry.postId)),
    )
    .sort((left, right) => right.lastUsedAt.localeCompare(left.lastUsedAt))
    .slice(0, MAX_TRANSLATION_CACHE_ENTRIES);
};

export const cacheEntriesForPosts = (
  posts: RedditPost[],
  entries: TranslationCacheEntry[],
  cacheVersion: string,
  now = new Date(),
): TranslationCacheEntry[] => {
  const entriesById = new Map(entries.map((entry) => [entry.postId, entry]));
  const usedAt = now.toISOString();
  return posts.flatMap((post) => {
    const entry = entriesById.get(post.id);
    if (
      !entry ||
      entry.cacheVersion !== cacheVersion ||
      entry.fingerprint !== postFingerprint(post) ||
      entry.translation.redditId !== post.id
    ) {
      return [];
    }
    return [{ ...entry, lastUsedAt: usedAt }];
  });
};

export const writeTranslationCache = (
  storage: StorageLike,
  feed: FeedResponse,
  currentEntries: TranslationCacheEntry[],
  now = new Date(),
): StorageWriteResult => {
  const cacheVersion = feed.translationCacheVersion;
  if (!cacheVersion) return { ok: true };
  const timestamp = now.toISOString();
  const nextById = new Map(
    currentEntries
      .filter((entry) => entry.cacheVersion === cacheVersion)
      .map((entry) => [entry.postId, entry]),
  );
  for (const item of feed.items) {
    if (!item.translation) continue;
    nextById.set(item.id, {
      postId: item.id,
      fingerprint: postFingerprint(item),
      cacheVersion,
      translation: item.translation,
      cachedAt: timestamp,
      lastUsedAt: timestamp,
    });
  }
  const entries = Array.from(nextById.values())
    .sort((left, right) => right.lastUsedAt.localeCompare(left.lastUsedAt))
    .slice(0, MAX_TRANSLATION_CACHE_ENTRIES);
  try {
    storage.setItem(TRANSLATION_CACHE_STORAGE_KEY, JSON.stringify(entries));
    return { ok: true };
  } catch (error) {
    return storageWriteFailure(error);
  }
};

export const readSeenPostIds = (
  storage: StorageLike,
  now = new Date(),
): string[] => {
  return readSeenPosts(storage, now).map((entry) => entry.id);
};

const readSeenPosts = (storage: StorageLike, now: Date): SeenPost[] => {
  const parsed = parse(storage, SEEN_POSTS_STORAGE_KEY);
  if (!Array.isArray(parsed)) return [];
  const known = new Set<string>();
  return parsed
    .filter(isSeenPost)
    .filter(
      (entry) =>
        validDate(entry.lastSeenAt, now.getTime()) &&
        !known.has(entry.id) &&
        Boolean(known.add(entry.id)),
    )
    .sort((left, right) => right.lastSeenAt.localeCompare(left.lastSeenAt))
    .slice(0, MAX_SEEN_POSTS);
};

export const writeSeenPostIds = (
  storage: StorageLike,
  ids: string[],
  now = new Date(),
): StorageWriteResult => {
  const timestamp = now.toISOString();
  const entriesById = new Map(
    readSeenPosts(storage, now).map((entry) => [entry.id, entry]),
  );
  for (const id of ids) {
    if (!id || id.length > 128) continue;
    entriesById.set(id, { id, lastSeenAt: timestamp });
  }
  const entries = Array.from(entriesById.values())
    .sort((left, right) => right.lastSeenAt.localeCompare(left.lastSeenAt))
    .slice(0, MAX_SEEN_POSTS);
  try {
    storage.setItem(SEEN_POSTS_STORAGE_KEY, JSON.stringify(entries));
    return { ok: true };
  } catch (error) {
    return storageWriteFailure(error);
  }
};

export const readTranslationCacheFromBrowser = (cacheVersion: string) => {
  const storage = getBrowserStorage();
  return storage ? readTranslationCache(storage, cacheVersion) : [];
};

export const readSeenPostIdsFromBrowser = () => {
  const storage = getBrowserStorage();
  return storage ? readSeenPostIds(storage) : [];
};

export const writeTranslationCacheToBrowser = (
  feed: FeedResponse,
  entries: TranslationCacheEntry[],
) => {
  const storage = getBrowserStorage();
  return storage
    ? writeTranslationCache(storage, feed, entries)
    : ({ ok: false, reason: "unavailable" } as const);
};

export const writeSeenPostIdsToBrowser = (ids: string[]) => {
  const storage = getBrowserStorage();
  return storage
    ? writeSeenPostIds(storage, ids)
    : ({ ok: false, reason: "unavailable" } as const);
};
