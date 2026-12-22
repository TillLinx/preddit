/** @vitest-environment jsdom */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FeedItem } from "@/lib/feed/refresh";

import { PostList } from "./post-list";

const item: FeedItem = {
  id: "hn_42",
  subreddit: "Ask HN",
  title: "Original title",
  author: "alice",
  permalink: "https://news.ycombinator.com/item?id=42",
  publishedAt: "2026-07-21T01:00:00.000Z",
  updatedAt: "2026-07-21T01:00:00.000Z",
  body: "Original body",
  thumbnailUrl: null,
  source: "hackernews",
  translation: {
    redditId: "hn_42",
    titleZh: "中文标题",
    bodyZh: "中文正文",
    summaryZh: "中文摘要",
    ideaSignalZh: "中文信号",
    category: "discussion",
  },
};

describe("PostList", () => {
  it("uses its title link as the only detail affordance", () => {
    render(<PostList items={[item]} />);

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("中文标题");
    expect(links[0]).toHaveAttribute("href", "/post/hn_42");
    expect(screen.queryByText("查看详情")).not.toBeInTheDocument();
  });

  it("opens a known post in the local detail layer on a normal click", () => {
    const onOpenPost = vi.fn();
    render(<PostList items={[item]} onOpenPost={onOpenPost} />);

    fireEvent.click(screen.getByRole("link", { name: "中文标题" }));

    expect(onOpenPost).toHaveBeenCalledOnce();
    expect(onOpenPost).toHaveBeenCalledWith(item);
  });

  it("uses the compact Product Hunt source label", () => {
    render(
      <PostList
        items={[
          {
            ...item,
            id: "producthunt_42",
            source: "producthunt",
            subreddit: "Product launches",
          },
        ]}
      />,
    );

    expect(screen.getByText("PH · Prod launches")).toBeInTheDocument();
    expect(screen.queryByText("PH · Product launches")).not.toBeInTheDocument();
    expect(screen.queryByText("Product Hunt · Product launches")).not.toBeInTheDocument();
  });

  it("compresses long source names in the source tag", () => {
    render(
      <PostList
        items={[
          { ...item, id: "github_42", source: "github", subreddit: "AI projects" },
          { ...item, id: "techcrunch_42", source: "techcrunch", subreddit: "Startups" },
        ]}
      />,
    );

    expect(screen.getByText("GH · AI projects")).toBeInTheDocument();
    expect(screen.getByText("TC · Startups")).toBeInTheDocument();
    expect(screen.queryByText("GitHub · AI projects")).not.toBeInTheDocument();
  });

  it("marks untranslated fallback text as raw so it stays left-aligned", () => {
    render(<PostList items={[{ ...item, id: "hn_raw", translation: null }]} />);

    expect(screen.getByText("Original body")).toHaveClass("is-raw");
  });
});
