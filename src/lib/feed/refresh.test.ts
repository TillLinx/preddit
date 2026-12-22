import { describe, expect, it } from "vitest";

import type {
  RedditFeedResult,
  RedditPost,
  RedditProvider,
} from "../reddit/types";
import type { PostTranslation, Translator } from "../translation/types";
import {
  feedFingerprint,
  keywordCacheVersion,
  postFingerprint,
  translationCacheVersion,
} from "./cache-protocol";
import { refreshCollectedFeed, refreshFeed } from "./refresh";

const provider: RedditProvider = {
  async fetchPosts() {
    return {
      fetchedAt: "2026-07-18T11:14:30Z",
      posts: [
        {
          id: "t3_abc",
          subreddit: "startups",
          title: "A useful tool",
          author: "/u/founder",
          permalink: "https://www.reddit.com/r/startups/comments/abc/post/",
          publishedAt: "2026-07-18T09:30:00Z",
          updatedAt: "2026-07-18T10:00:00Z",
          body: "Body",
          thumbnailUrl: null,
          source: "rss" as const,
        },
        {
          id: "t3_def",
          subreddit: "startups",
          title: "Another useful tool",
          author: "/u/builder",
          permalink: "https://www.reddit.com/r/startups/comments/def/post/",
          publishedAt: "2026-07-18T08:30:00Z",
          updatedAt: "2026-07-18T09:00:00Z",
          body: "Another body",
          thumbnailUrl: null,
          source: "rss" as const,
        },
      ],
    };
  },
};

describe("refreshFeed", () => {
  it("returns usable RSS items when the translator is not configured", async () => {
    const result = await refreshFeed(provider, null);

    expect(result.translationStatus).toBe("not_configured");
    expect(result.keywords).toBeNull();
    expect(result.items[0]).toMatchObject({
      id: "t3_abc",
      translation: null,
    });
  });

  it("attaches translations by Reddit id and returns the keyword digest", async () => {
    const translator: Translator = {
      async translate() {
        return {
          keywords: [
            { term: "工具化需求", postIds: ["t3_abc", "t3_def"] },
          ],
          translations: [
            {
              redditId: "t3_def",
              titleZh: "另一个实用工具",
              bodyZh: "另一篇正文",
              summaryZh: "作者介绍了另一个实用工具。",
              ideaSignalZh: "反映另一种工具需求。",
              category: "pain_point" as const,
            },
            {
              redditId: "t3_abc",
              titleZh: "一个实用工具",
              bodyZh: "正文",
              summaryZh: "作者介绍了一个实用工具。",
              ideaSignalZh: "可能反映工具化需求。",
              category: "startup_idea" as const,
            },
          ],
        };
      },
    };

    const result = await refreshFeed(provider, translator);

    expect(result.translationStatus).toBe("translated");
    expect(result.keywords).toEqual([
      { term: "工具化需求", postIds: ["t3_abc", "t3_def"] },
    ]);
    expect(result.keywordCacheVersion).toBe(keywordCacheVersion());
    expect(result.items[0].translation?.titleZh).toBe("一个实用工具");
    expect(result.items[1].translation?.titleZh).toBe("另一个实用工具");
  });

  it("passes unchanged device-local translations to the translator for reuse", async () => {
    const cachedTranslation: PostTranslation = {
      redditId: "t3_abc",
      titleZh: "缓存标题",
      bodyZh: "缓存正文",
      summaryZh: "缓存摘要",
      ideaSignalZh: "缓存信号",
      category: "startup_idea",
    };
    const previousFeed = {
      refreshedAt: "2026-07-18T10:30:00Z",
      fetchedAt: "2026-07-18T10:29:00Z",
      source: "rss" as const,
      translationStatus: "translated" as const,
      keywords: [{ term: "旧词", postIds: ["t3_abc"] }],
      keywordCacheVersion: keywordCacheVersion(),
      translationCacheVersion: translationCacheVersion(),
      items: [
        {
          ...(await provider.fetchPosts()).posts[0],
          translation: cachedTranslation,
        },
      ],
    };
    let reusable: PostTranslation[] = [];
    const translator: Translator = {
      async translate(posts, reusableTranslations = []) {
        reusable = reusableTranslations;
        return {
          keywords: [{ term: "新词", postIds: ["t3_abc", "t3_def"] }],
          translations: [
            cachedTranslation,
            {
              redditId: "t3_def",
              titleZh: "新标题",
              bodyZh: "新正文",
              summaryZh: "新摘要",
              ideaSignalZh: "",
              category: "other",
            },
          ],
        };
      },
    };

    const result = await refreshFeed(provider, translator, previousFeed);

    expect(reusable).toEqual([cachedTranslation]);
    expect(result.items[0].translation).toEqual(cachedTranslation);
  });

  it("does not reuse a translation when source content changed", async () => {
    const cachedTranslation: PostTranslation = {
      redditId: "t3_abc",
      titleZh: "缓存标题",
      bodyZh: "缓存正文",
      summaryZh: "缓存摘要",
      ideaSignalZh: "",
      category: "other",
    };
    const source = (await provider.fetchPosts()).posts[0];
    const previousFeed = {
      refreshedAt: "2026-07-18T10:30:00Z",
      fetchedAt: "2026-07-18T10:29:00Z",
      source: "rss" as const,
      translationStatus: "translated" as const,
      keywords: [{ term: "旧词", postIds: ["t3_abc"] }],
      keywordCacheVersion: keywordCacheVersion(),
      translationCacheVersion: translationCacheVersion(),
      items: [
        {
          ...source,
          title: "Changed title",
          translation: cachedTranslation,
        },
      ],
    };
    let reusable: PostTranslation[] = [];
    const translator: Translator = {
      async translate(posts, reusableTranslations = []) {
        reusable = reusableTranslations;
        return {
          keywords: [{ term: "新词", postIds: ["t3_abc", "t3_def"] }],
          translations: posts.map((post) => ({
            redditId: post.id,
            titleZh: "新翻译",
            bodyZh: "",
            summaryZh: "新摘要",
            ideaSignalZh: "",
            category: "other" as const,
          })),
        };
      },
    };

    await refreshFeed(provider, translator, previousFeed);

    expect(reusable).toEqual([]);
  });

  it("reuses the complete previous result without calling the translator", async () => {
    const posts = (await provider.fetchPosts()).posts;
    const translations: PostTranslation[] = posts.map((post) => ({
      redditId: post.id,
      titleZh: `缓存 ${post.title}`,
      bodyZh: "缓存正文",
      summaryZh: "缓存摘要",
      ideaSignalZh: "",
      category: "other",
    }));
    const previousFeed = {
      refreshedAt: "2026-07-18T10:30:00Z",
      fetchedAt: "2026-07-18T10:29:00Z",
      source: "rss" as const,
      translationStatus: "translated" as const,
      keywords: [{ term: "缓存关键词", postIds: posts.map((post) => post.id) }],
      keywordCacheVersion: keywordCacheVersion(),
      feedSignature: feedFingerprint(posts),
      translationCacheVersion: translationCacheVersion(),
      items: posts.map((post, index) => ({
        ...post,
        translation: translations[index],
      })),
    };
    const translator: Translator = {
      async translate() {
        throw new Error("translator should not be called");
      },
    };

    const result = await refreshFeed(provider, translator, previousFeed);

    expect(result.keywords).toEqual(previousFeed.keywords);
    expect(result.items.map((item) => item.translation)).toEqual(translations);
  });

  it("regenerates keywords for an older cached feed that only has a briefing", async () => {
    const posts = (await provider.fetchPosts()).posts;
    const translations: PostTranslation[] = posts.map((post) => ({
      redditId: post.id,
      titleZh: `缓存 ${post.title}`,
      bodyZh: "缓存正文",
      summaryZh: "缓存摘要",
      ideaSignalZh: "",
      category: "other",
    }));
    const previousFeed = {
      refreshedAt: "2026-07-18T10:30:00Z",
      fetchedAt: "2026-07-18T10:29:00Z",
      source: "rss" as const,
      translationStatus: "translated" as const,
      feedSignature: feedFingerprint(posts),
      translationCacheVersion: translationCacheVersion(),
      items: posts.map((post, index) => ({
        ...post,
        translation: translations[index],
      })),
    };
    let reusable: PostTranslation[] = [];
    const translator: Translator = {
      async translate(postsToTranslate, reusableTranslations = []) {
        reusable = reusableTranslations;
        return {
          keywords: [{ term: "新词", postIds: postsToTranslate.map((item) => item.id) }],
          translations: reusableTranslations,
        };
      },
    };

    const result = await refreshFeed(provider, translator, previousFeed);

    expect(reusable).toHaveLength(posts.length);
    expect(result.keywords).toEqual([
      { term: "新词", postIds: posts.map((item) => item.id) },
    ]);
  });

  it("reuses an unchanged Hacker News translation when ranking changes", async () => {
    const post = {
      id: "hn_123",
      subreddit: "Hacker News",
      title: "AI startup story",
      author: "founder",
      permalink: "https://example.com/story",
      publishedAt: "2026-07-18T09:30:00Z",
      updatedAt: "2026-07-18T09:30:00Z",
      body: "Original story excerpt",
      thumbnailUrl: null,
      source: "hackernews" as const,
    };
    const cachedTranslation: PostTranslation = {
      redditId: post.id,
      titleZh: "AI 创业故事",
      bodyZh: "原始故事摘要",
      summaryZh: "缓存摘要",
      ideaSignalZh: "缓存信号",
      category: "startup_idea",
    };
    const previousFeed = {
      refreshedAt: "2026-07-18T10:30:00Z",
      fetchedAt: "2026-07-18T10:29:00Z",
      source: "hackernews" as const,
      translationStatus: "translated" as const,
      keywords: [{ term: "AI 创业", postIds: [post.id] }],
      keywordCacheVersion: keywordCacheVersion(),
      feedSignature: feedFingerprint([post]),
      translationCacheVersion: translationCacheVersion(),
      items: [{ ...post, translation: cachedTranslation }],
    };
    const rankingChangedProvider: RedditProvider = {
      async fetchPosts() {
        return {
          fetchedAt: "2026-07-18T11:14:30Z",
          source: "hackernews",
          posts: [post],
        };
      },
    };
    const translator: Translator = {
      async translate() {
        throw new Error("unchanged HN content should not be translated again");
      },
    };

    const result = await refreshFeed(
      rankingChangedProvider,
      translator,
      previousFeed,
    );

    expect(result.items[0].translation).toEqual(cachedTranslation);
    expect(result.keywords).toEqual(previousFeed.keywords);
  });
});

describe("refreshCollectedFeed keyword digest reuse", () => {
  const collectedFeed = async (): Promise<RedditFeedResult> => ({
    fetchedAt: "2026-07-18T11:14:30Z",
    source: "rss",
    posts: (await provider.fetchPosts()).posts,
  });
  const translationsFor = (posts: RedditPost[]): PostTranslation[] =>
    posts.map((post) => ({
      redditId: post.id,
      titleZh: `缓存 ${post.title}`,
      bodyZh: "缓存正文",
      summaryZh: "缓存摘要",
      ideaSignalZh: "",
      category: "other" as const,
    }));
  const entriesFor = (posts: RedditPost[], translations: PostTranslation[]) =>
    posts.map((post, index) => ({
      postId: post.id,
      fingerprint: postFingerprint(post),
      cacheVersion: translationCacheVersion(),
      translation: translations[index],
      cachedAt: "2026-07-18T10:00:00Z",
      lastUsedAt: "2026-07-18T10:00:00Z",
    }));

  it("reuses cached keywords without calling the translator when translations are complete", async () => {
    const feed = await collectedFeed();
    const translations = translationsFor(feed.posts);
    const cachedKeywords = {
      feedSignature: feedFingerprint(feed.posts),
      cacheVersion: keywordCacheVersion(),
      keywords: [
        { term: "缓存关键词", postIds: feed.posts.map((post) => post.id) },
      ],
    };
    const translator: Translator = {
      async translate() {
        throw new Error("translator should not be called");
      },
    };

    const result = await refreshCollectedFeed(
      feed,
      translator,
      entriesFor(feed.posts, translations),
      cachedKeywords,
    );

    expect(result.keywords).toEqual(cachedKeywords.keywords);
    expect(result.items.map((item) => item.translation)).toEqual(translations);
  });

  it("regenerates keywords when the cached keyword version is stale", async () => {
    const feed = await collectedFeed();
    const translations = translationsFor(feed.posts);
    const cachedKeywords = {
      feedSignature: feedFingerprint(feed.posts),
      cacheVersion: "stale-keyword-version",
      keywords: [{ term: "旧词", postIds: feed.posts.map((post) => post.id) }],
    };
    let received: PostTranslation[] = [];
    const translator: Translator = {
      async translate(posts, reusableTranslations = []) {
        received = reusableTranslations;
        return {
          keywords: [{ term: "新词", postIds: posts.map((post) => post.id) }],
          translations: reusableTranslations,
        };
      },
    };

    const result = await refreshCollectedFeed(
      feed,
      translator,
      entriesFor(feed.posts, translations),
      cachedKeywords,
    );

    expect(received).toEqual(translations);
    expect(result.keywords).toEqual([
      { term: "新词", postIds: feed.posts.map((post) => post.id) },
    ]);
  });

  it("regenerates keywords when no cached digest is sent", async () => {
    const feed = await collectedFeed();
    const translations = translationsFor(feed.posts);
    let calls = 0;
    const translator: Translator = {
      async translate(posts, reusableTranslations = []) {
        calls += 1;
        return {
          keywords: [{ term: "新词", postIds: posts.map((post) => post.id) }],
          translations: reusableTranslations,
        };
      },
    };

    const result = await refreshCollectedFeed(
      feed,
      translator,
      entriesFor(feed.posts, translations),
      null,
    );

    expect(calls).toBe(1);
    expect(result.keywords).toEqual([
      { term: "新词", postIds: feed.posts.map((post) => post.id) },
    ]);
  });
});
