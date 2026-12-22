/** @vitest-environment jsdom */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { FeedItem } from "@/lib/feed/refresh";
import { FAVORITES_STORAGE_KEY } from "@/lib/storage/favorites-storage";

import { FavoriteButton } from "./favorite-button";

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

beforeEach(() => {
  localStorage.clear();
});

describe("FavoriteButton", () => {
  it("wraps the star so press feedback never moves the button label", () => {
    const { container } = render(<FavoriteButton item={item} />);

    expect(container.querySelector(".favorite-button .favorite-star svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "收藏帖子" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("toggles and persists a favorite on this device", () => {
    render(<FavoriteButton item={item} />);
    const button = screen.getByRole("button", { name: "收藏帖子" });

    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAccessibleName("取消收藏");
    expect(
      JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? "[]"),
    ).toHaveLength(1);

    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(
      JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) ?? "[]"),
    ).toHaveLength(0);
  });
});
