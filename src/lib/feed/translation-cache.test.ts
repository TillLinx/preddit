import { describe, expect, it } from "vitest";

import type { FeedResponse } from "./refresh";
import { parseTranslationCache } from "./translation-cache";

const feed: FeedResponse = {
  refreshedAt: "2026-07-19T06:00:00.000Z",
  fetchedAt: "2026-07-19T05:59:00.000Z",
  source: "hackernews",
  translationStatus: "translated",
  keywords: [{ term: "产品发布", postIds: ["hn_1"] }],
  items: [
    {
      id: "hn_1",
      subreddit: "Hacker News",
      title: "Story",
      author: "author",
      permalink: "https://example.com/story",
      publishedAt: "2026-07-19T05:00:00.000Z",
      updatedAt: "2026-07-19T05:00:00.000Z",
      body: "Body",
      thumbnailUrl: null,
      source: "hackernews",
      translation: {
        redditId: "hn_1",
        titleZh: "故事",
        bodyZh: "正文",
        summaryZh: "摘要",
        ideaSignalZh: "",
        category: "other",
      },
    },
  ],
};

describe("parseTranslationCache", () => {
  it("accepts a valid device-local feed cache", () => {
    expect(parseTranslationCache({ previousFeed: feed })).toEqual(feed);
  });

  it("ignores missing, malformed, or oversized cache payloads", () => {
    expect(parseTranslationCache(null)).toBeNull();
    expect(parseTranslationCache({ previousFeed: { items: [] } })).toBeNull();
    expect(
      parseTranslationCache({ previousFeed: feed }, 1),
    ).toBeNull();
  });
});
