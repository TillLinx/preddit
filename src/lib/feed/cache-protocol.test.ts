import { describe, expect, it } from "vitest";

import type { RedditPost } from "../reddit/types";
import {
  feedFingerprint,
  isCachedKeywords,
  isFeedKeyword,
  keywordCacheVersion,
  postFingerprint,
  reusableTranslationsForPosts,
  translationCacheVersion,
} from "./cache-protocol";

const post = (overrides: Partial<RedditPost> = {}): RedditPost => ({
  id: "hn_1",
  subreddit: "Show HN",
  title: "Launch an AI workflow tool",
  author: "founder",
  permalink: "https://example.com/tool",
  publishedAt: "2026-07-21T09:00:00.000Z",
  updatedAt: "2026-07-21T09:00:00.000Z",
  body: "A concrete description of the product and its first users.",
  thumbnailUrl: null,
  source: "hackernews",
  ...overrides,
});

describe("translation cache protocol", () => {
  it("keys translations to source text rather than ranking or engagement metadata", () => {
    const original = post();
    const reprioritized = post({
      updatedAt: "2026-07-21T12:00:00.000Z",
      sourceScore: 999,
      commentCount: 400,
      isNew: false,
    });

    expect(postFingerprint(reprioritized)).toBe(postFingerprint(original));
    expect(postFingerprint(post({ body: "A materially changed description." }))).not.toBe(
      postFingerprint(original),
    );
  });

  it("reuses a keyword digest when the selected content is merely reordered", () => {
    const first = post();
    const second = post({ id: "hn_2", permalink: "https://example.com/second" });

    expect(feedFingerprint([first, second])).toBe(feedFingerprint([second, first]));
  });

  it("versions the keyword digest separately from per-post translations", () => {
    expect(keywordCacheVersion()).not.toBe(translationCacheVersion());
    expect(keywordCacheVersion("m")).toBe(`${keywordCacheVersion().split(":")[0]}:m`);
    expect(translationCacheVersion("m")).toBe(`${translationCacheVersion().split(":")[0]}:m`);
  });

  it("validates cached keyword digests and rejects the retired briefing shape", () => {
    const digest = {
      feedSignature: "f_1",
      cacheVersion: "v",
      keywords: [{ term: "AI 编程", postIds: ["hn_1"] }],
    };

    expect(isFeedKeyword({ term: "AI 编程", postIds: ["hn_1"] })).toBe(true);
    expect(isFeedKeyword({ term: "   ", postIds: ["hn_1"] })).toBe(false);
    expect(isFeedKeyword({ term: "AI 编程", postIds: [""] })).toBe(false);
    expect(isFeedKeyword({ term: "AI 编程" })).toBe(false);
    expect(isCachedKeywords(digest)).toBe(true);
    expect(isCachedKeywords({ ...digest, keywords: [{ term: "AI 编程" }] })).toBe(false);
    expect(isCachedKeywords({ feedSignature: "f_1", keywords: digest.keywords })).toBe(false);
    expect(
      isCachedKeywords({ feedSignature: "f_1", cacheVersion: "v", briefing: {} }),
    ).toBe(false);
    expect(isCachedKeywords(null)).toBe(false);
  });

  it("only returns entries whose source text and prompt version still match", () => {
    const original = post();
    const cacheVersion = translationCacheVersion();
    const entry = {
      postId: original.id,
      fingerprint: postFingerprint(original),
      cacheVersion,
      cachedAt: "2026-07-21T09:00:00.000Z",
      lastUsedAt: "2026-07-21T09:00:00.000Z",
      translation: {
        redditId: original.id,
        titleZh: "发布一款 AI 工作流工具",
        bodyZh: "产品描述",
        summaryZh: "面向早期用户的工作流工具。",
        ideaSignalZh: "首批用户验证自动化需求。",
        evidenceZh: "原文说明了产品和首批用户。",
        signalLevel: "watch" as const,
        category: "product_launch" as const,
      },
    };

    expect(reusableTranslationsForPosts([original], [entry], cacheVersion)).toEqual([
      entry.translation,
    ]);
    expect(
      reusableTranslationsForPosts(
        [post({ body: "Changed content" })],
        [entry],
        cacheVersion,
      ),
    ).toEqual([]);
    expect(
      reusableTranslationsForPosts([original], [entry], `${cacheVersion}:changed`),
    ).toEqual([]);
  });
});
