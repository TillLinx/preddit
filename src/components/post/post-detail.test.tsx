/** @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import type { FeedItem } from "@/lib/feed/refresh";

import { PostDetail } from "./post-detail";

const item: FeedItem = {
  id: "techcrunch_42",
  subreddit: "Startups",
  title: "Original title",
  author: "alice",
  permalink: "https://techcrunch.com/42",
  publishedAt: "2026-07-21T01:00:00.000Z",
  updatedAt: "2026-07-21T01:00:00.000Z",
  body: "Original body",
  thumbnailUrl: null,
  source: "techcrunch",
  translation: {
    redditId: "techcrunch_42",
    titleZh: "中文标题",
    bodyZh: "中文正文",
    summaryZh: "中文摘要",
    ideaSignalZh: "中文信号",
    category: "discussion",
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

describe("PostDetail", () => {
  it("moves overlay focus to the title instead of the back button", () => {
    render(
      <PostDetail id={item.id} initialItem={item} onClose={() => {}} overlay />,
    );

    const heading = screen.getByRole("heading", { level: 1, name: "中文标题" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole("button", { name: "返回" })).not.toBe(
      document.activeElement,
    );
  });
});
