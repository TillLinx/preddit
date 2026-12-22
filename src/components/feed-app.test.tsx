/** @vitest-environment jsdom */

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import { FeedApp } from "./feed-app";
import type { FeedItem, FeedResponse } from "@/lib/feed/refresh";
import {
  FAVORITES_STORAGE_KEY,
  type SavedPost,
} from "@/lib/storage/favorites-storage";
import { FEED_STORAGE_KEY } from "@/lib/storage/feed-storage";

const item: FeedItem = {
  id: "techcrunch_7",
  subreddit: "Startups",
  title: "Original title",
  author: "alice",
  permalink: "https://techcrunch.com/7",
  publishedAt: "2026-07-21T01:00:00.000Z",
  updatedAt: "2026-07-21T01:00:00.000Z",
  body: "Original body",
  thumbnailUrl: null,
  source: "techcrunch",
  translation: {
    redditId: "techcrunch_7",
    titleZh: "中文标题",
    bodyZh: "中文正文",
    summaryZh: "中文摘要",
    ideaSignalZh: "中文信号",
    category: "discussion",
  },
};

const feed: FeedResponse = {
  refreshedAt: "2026-07-21T02:00:00.000Z",
  fetchedAt: "2026-07-21T02:00:00.000Z",
  source: "mixed",
  translationStatus: "translated",
  briefing: null,
  items: [item],
};

const favorite: SavedPost = {
  item,
  savedAt: "2026-07-21T03:00:00.000Z",
};

const pressBack = () => {
  act(() => {
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
  });
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  localStorage.setItem(FEED_STORAGE_KEY, JSON.stringify(feed));
  localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([favorite]));
});

describe("FeedApp favorites round-trip", () => {
  it("reopens the favorites sheet after returning from a favorite post", () => {
    const { container } = render(<FeedApp />);
    const sheet = container.querySelector(".sheet-layer") as HTMLElement;
    expect(sheet).toHaveAttribute("data-open", "false");

    fireEvent.click(screen.getByRole("button", { name: /打开收藏库/ }));
    expect(sheet).toHaveAttribute("data-open", "true");

    fireEvent.click(within(sheet).getByRole("link", { name: /中文标题/ }));
    expect(container.querySelector(".post-detail")).not.toBeNull();
    expect(sheet).toHaveAttribute("data-open", "false");

    pressBack();
    expect(container.querySelector(".post-detail")).toBeNull();
    expect(sheet).toHaveAttribute("data-open", "true");

    fireEvent.click(within(sheet).getByRole("link", { name: /中文标题/ }));
    expect(sheet).toHaveAttribute("data-open", "false");
    pressBack();
    expect(sheet).toHaveAttribute("data-open", "true");
  });

  it("keeps the favorites sheet closed when a post was opened from the feed", () => {
    const { container } = render(<FeedApp />);
    const sheet = container.querySelector(".sheet-layer") as HTMLElement;

    fireEvent.click(container.querySelector(".post-list h2 a") as HTMLElement);
    expect(container.querySelector(".post-detail")).not.toBeNull();

    pressBack();
    expect(container.querySelector(".post-detail")).toBeNull();
    expect(sheet).toHaveAttribute("data-open", "false");
  });

  it("reopens the favorite detail on forward navigation and returns to the sheet", () => {
    const { container } = render(<FeedApp />);
    const sheet = container.querySelector(".sheet-layer") as HTMLElement;

    fireEvent.click(screen.getByRole("button", { name: /打开收藏库/ }));
    fireEvent.click(within(sheet).getByRole("link", { name: /中文标题/ }));
    pressBack();
    expect(sheet).toHaveAttribute("data-open", "true");

    act(() => {
      window.dispatchEvent(
        new PopStateEvent("popstate", { state: { predditPostId: item.id } }),
      );
    });
    expect(container.querySelector(".post-detail")).not.toBeNull();
    expect(sheet).toHaveAttribute("data-open", "true");

    pressBack();
    expect(container.querySelector(".post-detail")).toBeNull();
    expect(sheet).toHaveAttribute("data-open", "true");
  });
});
