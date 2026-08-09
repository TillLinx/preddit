/** @vitest-environment jsdom */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedPost } from "@/lib/storage/favorites-storage";

import { FavoritesSheet } from "./favorites-sheet";

const favorite: SavedPost = {
  savedAt: "2026-07-19T09:26:00.000Z",
  item: {
    id: "t3_saved",
    subreddit: "startups",
    title: "Saved startup post",
    author: "founder",
    permalink: "https://www.reddit.com/r/startups/comments/saved",
    publishedAt: "2026-07-19T09:00:00.000Z",
    updatedAt: "2026-07-19T09:00:00.000Z",
    body: "Body",
    thumbnailUrl: null,
    source: "rss",
    translation: null,
  },
};

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
});

describe("FavoritesSheet", () => {
  it("shows device-local copy and closes once on Escape", () => {
    const onClose = vi.fn();
    const triggerRef = { current: document.createElement("button") };

    render(
      <FavoritesSheet
        favorites={[favorite]}
        open
        onClose={onClose}
        triggerRef={triggerRef}
      />,
    );

    expect(screen.getByText("数据保存于该设备 · 1 篇")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens a saved post in the local detail layer on a normal click", () => {
    const onClose = vi.fn();
    const onOpenPost = vi.fn();
    const triggerRef = { current: document.createElement("button") };

    render(
      <FavoritesSheet
        favorites={[favorite]}
        open
        onClose={onClose}
        onOpenPost={onOpenPost}
        triggerRef={triggerRef}
      />,
    );

    fireEvent.click(screen.getByRole("link", { name: /saved startup post/i }));

    expect(onOpenPost).toHaveBeenCalledOnce();
    expect(onOpenPost).toHaveBeenCalledWith(favorite.item);
    expect(onClose).not.toHaveBeenCalled();
  });
});
