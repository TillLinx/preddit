import { describe, expect, it } from "vitest";

import type { RedditProvider } from "../reddit/types";
import type { PostTranslation, Translator } from "../translation/types";
import { feedFingerprint, translationCacheVersion } from "./cache-protocol";
import { refreshFeed } from "./refresh";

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
    expect(result.briefing).toBeNull();
    expect(result.items[0]).toMatchObject({
      id: "t3_abc",
      translation: null,
    });
  });

  it("attaches translations by Reddit id", async () => {
    const translator: Translator = {
      async translate() {
        return {
          briefing: {
            titleZh: "今日创业简报",
            summaryZh: "一个实用工具值得关注。",
          },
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
    expect(result.briefing).toEqual({
      titleZh: "今日创业简报",
      summaryZh: "一个实用工具值得关注。",
    });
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
      briefing: { titleZh: "旧简报", summaryZh: "旧摘要" },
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
          briefing: { titleZh: "新简报", summaryZh: "新摘要" },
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
      briefing: { titleZh: "旧简报", summaryZh: "旧摘要" },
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
          briefing: { titleZh: "新简报", summaryZh: "新摘要" },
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
      briefing: { titleZh: "缓存简报", summaryZh: "缓存简报摘要" },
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

    expect(result.briefing).toEqual(previousFeed.briefing);
    expect(result.items.map((item) => item.translation)).toEqual(translations);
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
      briefing: { titleZh: "旧简报", summaryZh: "旧摘要" },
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
    expect(result.briefing).toEqual(previousFeed.briefing);
  });
});
