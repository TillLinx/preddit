import type { FeedItem, FeedResponse } from "../feed/refresh";
import { isFeedKeyword } from "../feed/cache-protocol";
import { contentSources } from "../reddit/types";
import { signalLevels, translationCategories } from "../translation/types";
import {
  getBrowserStorage,
  notifyStorageChange,
  storageWriteFailure,
  type StorageLike,
  type StorageWriteResult,
} from "./storage";

export const FEED_STORAGE_KEY = "preddit:feed:v2";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasString = (value: UnknownRecord, key: string) =>
  typeof value[key] === "string";

const isTranslation = (value: unknown) => {
  if (!isRecord(value)) return false;

  return (
    hasString(value, "redditId") &&
    hasString(value, "titleZh") &&
    hasString(value, "bodyZh") &&
    hasString(value, "summaryZh") &&
    hasString(value, "ideaSignalZh") &&
    (value.evidenceZh === undefined || typeof value.evidenceZh === "string") &&
    (value.signalLevel === undefined ||
      (typeof value.signalLevel === "string" &&
        signalLevels.includes(
          value.signalLevel as (typeof signalLevels)[number],
        ))) &&
    typeof value.category === "string" &&
    translationCategories.includes(
      value.category as (typeof translationCategories)[number],
    )
  );
};

export const isFeedItem = (value: unknown): value is FeedItem => {
  if (!isRecord(value)) return false;

  return (
    hasString(value, "id") &&
    hasString(value, "subreddit") &&
    hasString(value, "title") &&
    hasString(value, "author") &&
    hasString(value, "permalink") &&
    hasString(value, "publishedAt") &&
    hasString(value, "updatedAt") &&
    hasString(value, "body") &&
    (value.thumbnailUrl === null || typeof value.thumbnailUrl === "string") &&
    typeof value.source === "string" &&
    contentSources.includes(value.source as (typeof contentSources)[number]) &&
    (value.sourceScore === undefined || typeof value.sourceScore === "number") &&
    (value.commentCount === undefined || typeof value.commentCount === "number") &&
    (value.sourceReferences === undefined ||
      (Array.isArray(value.sourceReferences) &&
        value.sourceReferences.every(
          (source) =>
            typeof source === "string" &&
            contentSources.includes(
              source as (typeof contentSources)[number],
            ),
        ))) &&
    (value.isNew === undefined || typeof value.isNew === "boolean") &&
    (value.translation === null || isTranslation(value.translation))
  );
};

export const isFeedResponse = (value: unknown): value is FeedResponse => {
  if (!isRecord(value) || !Array.isArray(value.items)) return false;

  // Older device caches predate keywords (they carried a briefing instead);
  // missing keywords stay valid so those snapshots survive the upgrade.
  const hasKeywords =
    value.keywords === undefined ||
    value.keywords === null ||
    (Array.isArray(value.keywords) && value.keywords.every(isFeedKeyword));

  return (
    hasString(value, "refreshedAt") &&
    hasString(value, "fetchedAt") &&
    (value.source === "mixed" ||
      (typeof value.source === "string" &&
        contentSources.includes(
          value.source as (typeof contentSources)[number],
        ))) &&
    (value.translationStatus === "translated" ||
      value.translationStatus === "not_configured") &&
    (value.model === undefined || typeof value.model === "string") &&
    hasKeywords &&
    value.items.every(isFeedItem)
  );
};

let cachedFeedSnapshot: string | null | undefined;
let cachedFeedValue: FeedResponse | null = null;

export const parseFeedSnapshot = (snapshot: string | null): FeedResponse | null => {
  if (snapshot === cachedFeedSnapshot) return cachedFeedValue;
  cachedFeedSnapshot = snapshot;
  if (snapshot === null) {
    cachedFeedValue = null;
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(snapshot);
    cachedFeedValue = isFeedResponse(parsed) ? parsed : null;
  } catch {
    cachedFeedValue = null;
  }
  return cachedFeedValue;
};

export const readFeed = (storage: StorageLike): FeedResponse | null => {
  let serialized: string | null;
  try {
    serialized = storage.getItem(FEED_STORAGE_KEY);
  } catch {
    return null;
  }

  if (serialized === null) return null;

  return parseFeedSnapshot(serialized);
};

export const writeFeed = (
  storage: StorageLike,
  feed: FeedResponse,
): StorageWriteResult => {
  let serialized: string;
  try {
    serialized = JSON.stringify(feed);
  } catch (error) {
    return storageWriteFailure(error);
  }

  try {
    storage.setItem(FEED_STORAGE_KEY, serialized);
    return { ok: true };
  } catch (error) {
    return storageWriteFailure(error);
  }
};

export const readFeedFromBrowser = () => {
  const storage = getBrowserStorage();
  return storage ? readFeed(storage) : null;
};

export const writeFeedToBrowser = (feed: FeedResponse): StorageWriteResult => {
  const storage = getBrowserStorage();
  if (!storage) return { ok: false, reason: "unavailable" };

  const result = writeFeed(storage, feed);
  if (result.ok) notifyStorageChange(FEED_STORAGE_KEY);
  return result;
};
