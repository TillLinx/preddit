import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { feedFingerprint, translationCacheVersion } from "@/lib/feed/cache-protocol";
import type { RedditPost } from "@/lib/reddit/types";

const mocks = vi.hoisted(() => ({
  hackerNewsFetchPosts: vi.fn(),
  redditFetchPosts: vi.fn(),
}));

vi.mock("@/lib/hacker-news/provider", () => ({
  HackerNewsError: class HackerNewsError extends Error {
    constructor(readonly status: number) {
      super(`Hacker News request failed with ${status}`);
    }
  },
  HackerNewsProvider: class HackerNewsProvider {
    fetchPosts = mocks.hackerNewsFetchPosts;
  },
}));

vi.mock("@/lib/enrichment/external-page", () => ({
  enrichSelectedPosts: vi.fn(async (posts: unknown[]) => posts),
}));

vi.mock("@/lib/reddit/rss", () => ({
  RedditRssError: class RedditRssError extends Error {
    constructor(readonly status: number) {
      super(`Reddit RSS request failed with ${status}`);
    }
  },
  RedditRssProvider: class RedditRssProvider {
    fetchPosts = mocks.redditFetchPosts;
  },
  buildRedditRssUrl: vi.fn(() => "https://reddit.test/rss"),
}));

import { POST } from "./route";

const originalEnvironment = {
  accessCode: process.env.PREDDIT_ACCESS_CODE,
  contentSource: process.env.PREDDIT_CONTENT_SOURCE,
  dashscopeApiKey: process.env.DASHSCOPE_API_KEY,
};

describe("POST /api/refresh", () => {
  beforeEach(() => {
    mocks.hackerNewsFetchPosts.mockReset();
    mocks.redditFetchPosts.mockReset();
    process.env.PREDDIT_ACCESS_CODE = "";
    process.env.PREDDIT_CONTENT_SOURCE = "auto";
    delete process.env.DASHSCOPE_API_KEY;
    mocks.hackerNewsFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-19T10:00:00.000Z",
      source: "hackernews",
      posts: [],
    });
    mocks.redditFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-19T10:00:00.000Z",
      source: "rss",
      posts: [],
    });
  });

  afterEach(() => {
    if (originalEnvironment.accessCode === undefined) {
      delete process.env.PREDDIT_ACCESS_CODE;
    } else {
      process.env.PREDDIT_ACCESS_CODE = originalEnvironment.accessCode;
    }
    if (originalEnvironment.contentSource === undefined) {
      delete process.env.PREDDIT_CONTENT_SOURCE;
    } else {
      process.env.PREDDIT_CONTENT_SOURCE = originalEnvironment.contentSource;
    }
    if (originalEnvironment.dashscopeApiKey === undefined) {
      delete process.env.DASHSCOPE_API_KEY;
    } else {
      process.env.DASHSCOPE_API_KEY = originalEnvironment.dashscopeApiKey;
    }
  });

  it("uses Hacker News directly even when the obsolete source setting is auto", async () => {
    const response = await POST(
      new Request("https://preddit.test/api/refresh", {
        method: "POST",
        body: "{}",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.hackerNewsFetchPosts).toHaveBeenCalledOnce();
    expect(mocks.redditFetchPosts).not.toHaveBeenCalled();
  });

  it("enriches a signed collection without fetching Hacker News again", async () => {
    const posts: RedditPost[] = [
      {
        id: "techcrunch_1",
        subreddit: "Startups",
        title: "Startup raises a seed round",
        author: "Reporter",
        permalink: "https://example.com/story",
        publishedAt: "2026-07-21T09:00:00.000Z",
        updatedAt: "2026-07-21T09:00:00.000Z",
        body: "The company announced a concrete customer workflow.",
        thumbnailUrl: null,
        source: "techcrunch",
        isNew: true,
      },
    ];
    const response = await POST(
      new Request("https://preddit.test/api/refresh", {
        method: "POST",
        body: JSON.stringify({
          collection: {
            fetchedAt: "2026-07-21T10:00:00.000Z",
            source: "techcrunch",
            posts,
            feedSignature: feedFingerprint(posts),
            translationCacheVersion: translationCacheVersion(),
            collectionToken: null,
          },
          cachedTranslations: [],
          cachedKeywords: null,
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.hackerNewsFetchPosts).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      source: "techcrunch",
      translationStatus: "not_configured",
    });
  });

  it("does not fall back to an upstream fetch for a malformed collection", async () => {
    const response = await POST(
      new Request("https://preddit.test/api/refresh", {
        method: "POST",
        body: JSON.stringify({ collection: { posts: "not an array" } }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.hackerNewsFetchPosts).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({ code: "INVALID_COLLECTION" });
  });
});
