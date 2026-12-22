/** @vitest-environment jsdom */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FeedItem } from "@/lib/feed/refresh";

import { CategoryFilter } from "./category-filter";

const makeItem = (id: string, category: "ai_trend" | "discussion"): FeedItem => ({
  id,
  subreddit: "test",
  title: "Title",
  author: "author",
  permalink: `https://news.ycombinator.com/item?id=${id}`,
  publishedAt: "2026-07-21T01:00:00.000Z",
  updatedAt: "2026-07-21T01:00:00.000Z",
  body: "Body",
  thumbnailUrl: null,
  source: "hackernews",
  translation: {
    redditId: id,
    titleZh: "标题",
    bodyZh: "正文",
    summaryZh: "摘要",
    ideaSignalZh: "信号",
    category,
  },
});

describe("CategoryFilter", () => {
  const items = [makeItem("hn_1", "ai_trend"), makeItem("hn_2", "discussion")];

  it("draws one hidden highlight plate for the chip row", () => {
    const { container } = render(
      <CategoryFilter items={items} value="all" onChange={() => {}} />,
    );

    const thumbs = container.querySelectorAll(".category-thumb");
    expect(thumbs).toHaveLength(1);
    expect(thumbs[0]).toHaveAttribute("aria-hidden", "true");
    expect(thumbs[0]).toHaveAttribute("data-ready", "true");
    expect(screen.getByRole("button", { name: /^全部/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /AI 趋势/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("reports the chosen category", () => {
    const onChange = vi.fn();
    render(<CategoryFilter items={items} value="all" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: /AI 趋势/ }));

    expect(onChange).toHaveBeenCalledWith("ai_trend");
  });

  it("marks the selected chip when the value changes", () => {
    const { rerender } = render(
      <CategoryFilter items={items} value="all" onChange={() => {}} />,
    );

    rerender(<CategoryFilter items={items} value="discussion" onChange={() => {}} />);

    expect(screen.getByRole("button", { name: /讨论/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^全部/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("hides the plate when the selected category loses its chip", () => {
    const { container, rerender } = render(
      <CategoryFilter items={items} value="all" onChange={() => {}} />,
    );
    expect(container.querySelector(".category-thumb")).toHaveAttribute(
      "data-ready",
      "true",
    );

    rerender(
      <CategoryFilter
        items={[makeItem("hn_2", "discussion")]}
        value="ai_trend"
        onChange={() => {}}
      />,
    );

    expect(screen.queryByRole("button", { name: /AI 趋势/ })).not.toBeInTheDocument();
    expect(container.querySelector(".category-thumb")).not.toHaveAttribute(
      "data-ready",
    );
  });
});
