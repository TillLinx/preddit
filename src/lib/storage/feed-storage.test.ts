import { describe, expect, it } from "vitest";

import type { FeedResponse } from "../feed/refresh";
import {
  FEED_STORAGE_KEY,
  readFeed,
  writeFeed,
} from "./feed-storage";
import type { StorageLike } from "./storage";

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>();
  getError: Error | null = null;
  setError: Error | null = null;

  getItem(key: string) {
    if (this.getError) throw this.getError;
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.setError) throw this.setError;
    this.values.set(key, value);
  }
}

const feed: FeedResponse = {
  refreshedAt: "2026-07-19T10:00:00.000Z",
  fetchedAt: "2026-07-19T09:59:00.000Z",
  source: "rss",
  translationStatus: "translated",
  keywords: [{ term: "实用工具", postIds: ["t3_abc"] }],
  items: [
    {
      id: "t3_abc",
      subreddit: "startups",
      title: "Useful tool",
      author: "founder",
      permalink: "https://www.reddit.com/r/startups/comments/abc",
      publishedAt: "2026-07-19T09:00:00.000Z",
      updatedAt: "2026-07-19T09:01:00.000Z",
      body: "Body",
      thumbnailUrl: null,
      source: "rss",
      translation: {
        redditId: "t3_abc",
        titleZh: "实用工具",
        bodyZh: "正文",
        summaryZh: "摘要",
        ideaSignalZh: "需求信号",
        category: "startup_idea",
      },
    },
  ],
};

describe("feed storage", () => {
  it("round-trips a feed including its keyword digest", () => {
    const storage = new MemoryStorage();

    expect(writeFeed(storage, feed)).toEqual({ ok: true });
    expect(readFeed(storage)).toEqual(feed);
  });

  it("keeps an older cached feed that predates keywords valid", () => {
    const storage = new MemoryStorage();
    const legacyFeed: FeedResponse = { ...feed };
    delete legacyFeed.keywords;
    storage.values.set(
      FEED_STORAGE_KEY,
      JSON.stringify({
        ...legacyFeed,
        briefing: { titleZh: "今日简报", summaryZh: "旧简报正文。" },
      }),
    );

    expect(readFeed(storage)).toMatchObject({
      refreshedAt: feed.refreshedAt,
      items: feed.items,
    });
    expect(readFeed(storage)?.keywords).toBeUndefined();
  });

  it("rejects a cached feed whose keywords are malformed", () => {
    const storage = new MemoryStorage();
    storage.values.set(
      FEED_STORAGE_KEY,
      JSON.stringify({
        ...feed,
        keywords: [{ term: "", postIds: ["t3_abc"] }],
      }),
    );

    expect(readFeed(storage)).toBeNull();
  });

  it("returns null for malformed JSON or an invalid cached feed", () => {
    const storage = new MemoryStorage();
    storage.values.set(FEED_STORAGE_KEY, "{");
    expect(readFeed(storage)).toBeNull();

    storage.values.set(FEED_STORAGE_KEY, JSON.stringify({ ...feed, items: [{}] }));
    expect(readFeed(storage)).toBeNull();
  });

  it("treats unavailable reads as a cache miss", () => {
    const storage = new MemoryStorage();
    storage.getError = new Error("Storage access denied");

    expect(readFeed(storage)).toBeNull();
  });

  it("keeps the existing cache when a replacement cannot be written", () => {
    const storage = new MemoryStorage();
    storage.values.set(FEED_STORAGE_KEY, JSON.stringify(feed));
    storage.setError = Object.assign(new Error("quota exceeded"), {
      name: "QuotaExceededError",
    });

    expect(writeFeed(storage, { ...feed, refreshedAt: "2026-07-20T10:00:00.000Z" })).toEqual({
      ok: false,
      reason: "quota",
    });
    expect(readFeed({
      getItem: (key) => storage.values.get(key) ?? null,
      setItem: () => undefined,
    })).toEqual(feed);
  });

  it("reports non-quota write failures as unavailable", () => {
    const storage = new MemoryStorage();
    storage.setError = new Error("Storage access denied");

    expect(writeFeed(storage, feed)).toEqual({ ok: false, reason: "unavailable" });
  });
});
