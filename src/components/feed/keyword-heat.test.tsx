/** @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { FeedItem } from "@/lib/feed/refresh";
import type { FeedKeyword } from "@/lib/translation/types";

import { KeywordHeat } from "./keyword-heat";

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

const items = [
  item("a", "strong"),
  item("b", "watch"),
  item("c", "context"),
];

const keywords: FeedKeyword[] = [
  { term: "AI 编程", postIds: ["a", "b", "c"] },
  { term: "开源模型", postIds: ["b"] },
  { term: "智能体", postIds: ["c"] },
];

describe("KeywordHeat", () => {
  it("writes the conclusion title and renders sorted rows with counts", () => {
    const { container } = render(
      <KeywordHeat keywords={keywords} items={items} />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "今日关键 · AI 编程 / 开源模型" }),
    ).toBeInTheDocument();
    expect(screen.getByText("按覆盖篇数")).toBeInTheDocument();
    expect(screen.getByText("本轮 3 篇")).toBeInTheDocument();
    expect(container.querySelectorAll(".keyword-heat-caption span")).toHaveLength(2);

    const rows = container.querySelectorAll(".keyword-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.querySelector(".keyword-term")).toHaveTextContent("AI 编程");
    expect(rows[0]?.querySelector(".keyword-count")).toHaveTextContent("3 篇");
    expect(rows[0]?.querySelector(".keyword-signal")).toHaveAttribute(
      "data-signal",
      "strong",
    );
    expect(rows[0]?.querySelector(".keyword-signal")).toHaveTextContent("1 强");
    expect(rows[1]?.querySelector(".keyword-signal")).toHaveAttribute(
      "data-signal",
      "watch",
    );
    expect(rows[1]?.querySelector(".keyword-signal")).toHaveTextContent("1 观察");
    expect(rows[2]?.querySelector(".keyword-signal")).toBeNull();

    const fills = container.querySelectorAll(".keyword-bar-fill");
    expect(fills[0]).toHaveStyle({ width: "100%" });
    expect(fills[1]).toHaveStyle({ width: "33%" });
    expect(container.querySelector(".keyword-bar")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("shows a visible fallback line when keyword extraction failed", () => {
    render(<KeywordHeat keywords={[]} items={items} />);

    expect(screen.getByText("关键词暂不可用 · 本轮按分类浏览")).toHaveClass(
      "keyword-heat-fallback",
    );
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });

  it("renders nothing for legacy feeds without keywords or an empty list", () => {
    const { container: legacy } = render(<KeywordHeat items={items} />);
    expect(legacy.firstChild).toBeNull();

    const { container: none } = render(
      <KeywordHeat keywords={null} items={items} />,
    );
    expect(none.firstChild).toBeNull();

    const { container: empty } = render(
      <KeywordHeat keywords={keywords} items={[]} />,
    );
    expect(empty.firstChild).toBeNull();
  });
});
