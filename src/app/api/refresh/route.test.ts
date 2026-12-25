import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  feedFingerprint,
  keywordCacheVersion,
  translationCacheVersion,
} from "@/lib/feed/cache-protocol";
import type { RedditPost } from "@/lib/reddit/types";

const mocks = vi.hoisted(() => ({
  hackerNewsFetchPosts: vi.fn(),
  redditFetchPosts: vi.fn(),
  techCrunchFetchPosts: vi.fn(),
  githubFetchPosts: vi.fn(),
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

vi.mock("@/lib/techcrunch/provider", () => ({
  TechCrunchProvider: class TechCrunchProvider {
    fetchPosts = mocks.techCrunchFetchPosts;
  },
}));

vi.mock("@/lib/github/provider", () => ({
  GitHubProvider: class GitHubProvider {
    fetchPosts = mocks.githubFetchPosts;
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
  model: process.env.DASHSCOPE_MODEL,
  productHuntToken: process.env.PRODUCT_HUNT_TOKEN,
};

describe("POST /api/refresh", () => {
  beforeEach(() => {
    mocks.hackerNewsFetchPosts.mockReset();
    mocks.redditFetchPosts.mockReset();
    mocks.techCrunchFetchPosts.mockReset();
    mocks.githubFetchPosts.mockReset();
    process.env.PREDDIT_ACCESS_CODE = "";
    process.env.PREDDIT_CONTENT_SOURCE = "auto";
    delete process.env.DASHSCOPE_API_KEY;
    delete process.env.PRODUCT_HUNT_TOKEN;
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
    mocks.techCrunchFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-19T10:00:00.000Z",
      source: "techcrunch",
      posts: [],
    });
    mocks.githubFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-19T10:00:00.000Z",
      source: "github",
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
    if (originalEnvironment.model === undefined) {
      delete process.env.DASHSCOPE_MODEL;
    } else {
      process.env.DASHSCOPE_MODEL = originalEnvironment.model;
    }
    if (originalEnvironment.productHuntToken === undefined) {
      delete process.env.PRODUCT_HUNT_TOKEN;
    } else {
      process.env.PRODUCT_HUNT_TOKEN = originalEnvironment.productHuntToken;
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

  it("uses a whitelisted model from the request body for cache versions and response", async () => {
    const response = await POST(
      new Request("https://preddit.test/api/refresh", {
        method: "POST",
        body: JSON.stringify({
          seenIds: [],
          cachedTranslations: [],
          cachedKeywords: null,
          model: "qwen4-max",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.model).toBe("qwen4-max");
    expect(body.translationCacheVersion).toBe(translationCacheVersion("qwen4-max"));
    expect(body.keywordCacheVersion).toBe(keywordCacheVersion("qwen4-max"));
  });

  it("falls back to the configured default when the requested model is not whitelisted", async () => {
    process.env.DASHSCOPE_MODEL = "deepseek-v4.1-flash-1017";
    const response = await POST(
      new Request("https://preddit.test/api/refresh", {
        method: "POST",
        body: JSON.stringify({
          seenIds: [],
          cachedTranslations: [],
          cachedKeywords: null,
          model: "decision-model",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.model).toBe("deepseek-v4.1-flash-1017");
    expect(body.translationCacheVersion).toBe(
      translationCacheVersion("deepseek-v4.1-flash-1017"),
    );
    expect(body.keywordCacheVersion).toBe(
      keywordCacheVersion("deepseek-v4.1-flash-1017"),
    );
  });
});
