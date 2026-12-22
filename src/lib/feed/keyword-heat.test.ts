import { describe, expect, it } from "vitest";

import type { FeedItem } from "./refresh";
import { buildKeywordHeat, signalBadge } from "./keyword-heat";

const item = (
  id: string,
  signalLevel?: "strong" | "watch" | "context",
): FeedItem => ({
  id,
  subreddit: "Hacker News",
  title: `Story ${id}`,
  author: "author",
  permalink: `https://example.com/${id}`,
  publishedAt: "2026-07-21T09:00:00.000Z",
  updatedAt: "2026-07-21T09:00:00.000Z",
  body: "Body",
  thumbnailUrl: null,
  source: "hackernews",
  translation: {
    redditId: id,
    titleZh: `标题 ${id}`,
    bodyZh: "正文",
    summaryZh: "摘要",
    ideaSignalZh: "",
    signalLevel,
    category: "ai_trend",
  },
});

describe("buildKeywordHeat", () => {
  it("counts covered posts and strong/watch signals, ignoring unknown ids", () => {
    const items = [
      item("a", "strong"),
      item("b", "watch"),
      item("c", "context"),
      item("d"),
    ];

    const entries = buildKeywordHeat(
      [
        { term: "智能体", postIds: ["c"] },
        { term: "AI 编程", postIds: ["a", "b", "c", "zzz"] },
        { term: "开源", postIds: ["b", "d"] },
      ],
      items,
    );

    expect(entries.map((entry) => entry.term)).toEqual([
      "AI 编程",
      "开源",
      "智能体",
    ]);
    expect(entries[0]).toMatchObject({
      count: 3,
      strongCount: 1,
      watchCount: 1,
      postIds: ["a", "b", "c"],
    });
    expect(entries[0]?.ratio).toBe(1);
    expect(entries[1]).toMatchObject({ count: 2, strongCount: 0, watchCount: 1 });
    expect(entries[1]?.ratio).toBeCloseTo(2 / 3);
    expect(entries[2]).toMatchObject({ count: 1, strongCount: 0, watchCount: 0 });
    expect(entries[2]?.ratio).toBeCloseTo(1 / 3);
  });

  it("breaks coverage ties by strong count, then by term", () => {
    const items = [item("a", "strong"), item("b", "watch"), item("c", "context")];

    const entries = buildKeywordHeat(
      [
        { term: "乙", postIds: ["c"] },
        { term: "甲", postIds: ["b"] },
        { term: "丙", postIds: ["a"] },
      ],
      items,
    );

    expect(entries.map((entry) => entry.term)).toEqual(["丙", "乙", "甲"]);
  });

  it("drops keywords without matching posts and empty input", () => {
    expect(buildKeywordHeat(null, [item("a", "strong")])).toEqual([]);
    expect(buildKeywordHeat([], [item("a", "strong")])).toEqual([]);
    expect(buildKeywordHeat([{ term: "无", postIds: ["missing"] }], [item("a")])).toEqual([]);
    expect(buildKeywordHeat([{ term: "AI", postIds: ["a"] }], [])).toEqual([]);
  });

  it("prefers strong counts for the attention badge and falls back to watch", () => {
    const items = [item("a", "strong"), item("b", "watch"), item("c", "context")];
    const entries = buildKeywordHeat(
      [
        { term: "混合", postIds: ["a", "b", "c"] },
        { term: "观察", postIds: ["b"] },
        { term: "背景", postIds: ["c"] },
      ],
      items,
    );
    const byTerm = new Map(entries.map((entry) => [entry.term, entry]));

    expect(signalBadge(byTerm.get("混合")!)).toEqual({ kind: "strong", count: 1 });
    expect(signalBadge(byTerm.get("观察")!)).toEqual({ kind: "watch", count: 1 });
    expect(signalBadge(byTerm.get("背景")!)).toBeNull();
  });
});
