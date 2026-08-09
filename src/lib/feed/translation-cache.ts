import { isFeedResponse } from "../storage/feed-storage";
import type { FeedResponse } from "./refresh";

export const MAX_TRANSLATION_CACHE_BYTES = 256 * 1024;

export const parseTranslationCache = (
  value: unknown,
  maxBytes = MAX_TRANSLATION_CACHE_BYTES,
): FeedResponse | null => {
  if (typeof value !== "object" || value === null) return null;

  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return null;
  }
  if (new TextEncoder().encode(serialized).byteLength > maxBytes) return null;

  const previousFeed = (value as { previousFeed?: unknown }).previousFeed;
  return isFeedResponse(previousFeed) ? previousFeed : null;
};
