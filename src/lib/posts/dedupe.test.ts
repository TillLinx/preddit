import { describe, expect, it } from "vitest";

import type { RedditPost } from "../reddit/types";
import { dedupePosts } from "./dedupe";

const post = (overrides: Partial<RedditPost>): RedditPost => ({
  id: "t3_one",
  subreddit: "startups",
  title: "A startup idea",
  author: "/u/founder",
  permalink: "https://www.reddit.com/r/startups/comments/one/post/",
  publishedAt: "2026-07-18T09:30:00Z",
  updatedAt: "2026-07-18T10:00:00Z",
  body: "Body",
  thumbnailUrl: null,
  source: "rss",
  ...overrides,
});

describe("dedupePosts", () => {
  it("keeps only the first occurrence of a Reddit id", () => {
    expect(
      dedupePosts([
        post({}),
        post({ title: "Same post from another feed" }),
      ]),
    ).toHaveLength(1);
  });

  it("treats tracking variants of the same outbound link as duplicates", () => {
    const first = post({
      id: "t3_one",
      permalink: "https://example.com/product?utm_source=reddit&id=42",
    });
    const second = post({
      id: "t3_two",
      permalink: "https://www.example.com/product?id=42&utm_medium=social",
    });

    expect(dedupePosts([first, second])).toEqual([first]);
  });

  it("retains cross-source corroboration without marking same-source duplicates", () => {
    const result = dedupePosts([
      post({ permalink: "https://example.com/story", source: "hackernews" }),
      post({
        id: "techcrunch_story",
        permalink: "https://example.com/story?utm_source=rss",
        source: "techcrunch",
      }),
    ]);

    expect(result).toEqual([
      expect.objectContaining({
        source: "hackernews",
        sourceReferences: ["hackernews", "techcrunch"],
      }),
    ]);
  });
});
