import { describe, expect, it } from "vitest";

import { postFingerprint, translationCacheVersion } from "../feed/cache-protocol";
import type { FeedResponse } from "../feed/refresh";
import type { RedditPost } from "../reddit/types";
import type { StorageLike } from "./storage";
import {
  SEEN_POSTS_STORAGE_KEY,
  TRANSLATION_CACHE_STORAGE_KEY,
  cacheEntriesForPosts,
  readSeenPostIds,
  readTranslationCache,
  writeSeenPostIds,
  writeTranslationCache,
} from "./translation-cache";

const createStorage = (): StorageLike & { values: Map<string, string> } => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
};

const post = (overrides: Partial<RedditPost> = {}): RedditPost => ({
  id: "hn_1",
  subreddit: "Hacker News",
  title: "AI startup launch",
  author: "founder",
  permalink: "https://example.com/launch",
  publishedAt: "2026-07-21T09:00:00.000Z",
  updatedAt: "2026-07-21T09:00:00.000Z",
  body: "A detailed product launch with a named customer workflow.",
  thumbnailUrl: null,
  source: "hackernews",
  ...overrides,
});

const feed = (item: RedditPost): FeedResponse => ({
  refreshedAt: "2026-07-21T10:00:00.000Z",
  fetchedAt: "2026-07-21T10:00:00.000Z",
  source: "hackernews",
  translationStatus: "translated",
  keywords: [{ term: "产品发布", postIds: ["hn_1"] }],
  feedSignature: "f_test",
  translationCacheVersion: translationCacheVersion(),
  items: [
    {
      ...item,
      translation: {
        redditId: item.id,
        titleZh: "AI 创业产品发布",
        bodyZh: "产品发布详情",
        summaryZh: "新产品面向具体客户工作流。",
        ideaSignalZh: "客户工作流有自动化需求。",
        evidenceZh: "原文列出了产品和客户工作流。",
        signalLevel: "strong",
        category: "product_launch",
      },
    },
  ],
});

describe("persistent translation cache", () => {
  it("reuses unchanged source text and invalidates changed content", () => {
    const storage = createStorage();
    const original = post();
    const now = new Date("2026-07-21T10:00:00.000Z");
    expect(writeTranslationCache(storage, feed(original), [], now)).toEqual({ ok: true });

    const entries = readTranslationCache(storage, translationCacheVersion(), now);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.fingerprint).toBe(postFingerprint(original));
    expect(cacheEntriesForPosts([original], entries, translationCacheVersion(), now)).toHaveLength(1);
    expect(
      cacheEntriesForPosts(
        [post({ body: "A materially different product description." })],
        entries,
        translationCacheVersion(),
        now,
      ),
    ).toEqual([]);
  });

  it("does not revive the age of unseen historical items on each refresh", () => {
    const storage = createStorage();
    storage.setItem(
      SEEN_POSTS_STORAGE_KEY,
      JSON.stringify([
        { id: "old", lastSeenAt: "2026-07-01T10:00:00.000Z" },
        { id: "current", lastSeenAt: "2026-07-21T09:00:00.000Z" },
      ]),
    );
    const now = new Date("2026-07-21T10:00:00.000Z");

    expect(writeSeenPostIds(storage, ["current", "fresh"], now)).toEqual({ ok: true });
    expect(JSON.parse(storage.getItem(SEEN_POSTS_STORAGE_KEY) ?? "[]")).toEqual(
      expect.arrayContaining([
        { id: "old", lastSeenAt: "2026-07-01T10:00:00.000Z" },
        { id: "current", lastSeenAt: "2026-07-21T10:00:00.000Z" },
        { id: "fresh", lastSeenAt: "2026-07-21T10:00:00.000Z" },
      ]),
    );
    expect(
      readSeenPostIds(storage, new Date("2026-08-02T10:00:00.000Z")),
    ).toEqual(expect.arrayContaining(["current", "fresh"]));
    expect(
      readSeenPostIds(storage, new Date("2026-08-02T10:00:00.000Z")),
    ).not.toContain("old");
  });

  it("drops malformed cache entries instead of sending them back to the server", () => {
    const storage = createStorage();
    storage.setItem(
      TRANSLATION_CACHE_STORAGE_KEY,
      JSON.stringify([{ postId: "hn_1", translation: { redditId: "hn_1" } }]),
    );

    expect(readTranslationCache(storage, translationCacheVersion())).toEqual([]);
  });
});
