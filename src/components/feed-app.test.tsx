/** @vitest-environment jsdom */

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import { FeedApp } from "./feed-app";
import {
  DEFAULT_DASHSCOPE_MODEL,
  keywordCacheVersion,
} from "@/lib/feed/cache-protocol";
import type { FeedItem, FeedResponse } from "@/lib/feed/refresh";
import {
  FAVORITES_STORAGE_KEY,
  type SavedPost,
} from "@/lib/storage/favorites-storage";
import { FEED_STORAGE_KEY } from "@/lib/storage/feed-storage";
import { MODEL_STORAGE_KEY } from "@/lib/storage/model-selection";
import { MODEL_OPTIONS } from "@/lib/translation/models";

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
  keywords: null,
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

describe("FeedApp wordmark signal sweep", () => {
  it("exposes one accessible name and pauses while detail or favorites cover it", () => {
    const { container } = render(<FeedApp />);
    const wordmark = container.querySelector(".wordmark") as HTMLElement;

    expect(screen.getByRole("heading", { level: 1, name: "preddit" })).toBe(wordmark);
    expect(wordmark.querySelector(".wordmark-sheen")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(wordmark).toHaveAttribute("data-motion", "idle");
    expect(wordmark).not.toHaveAttribute("data-paused");

    fireEvent.click(container.querySelector(".post-list h2 a") as HTMLElement);
    expect(wordmark).toHaveAttribute("data-paused", "true");

    pressBack();
    expect(wordmark).not.toHaveAttribute("data-paused");

    fireEvent.click(screen.getByRole("button", { name: /打开收藏库/ }));
    expect(wordmark).toHaveAttribute("data-paused", "true");

    fireEvent.click(
      (container.querySelector(".sheet-header .icon-button") as HTMLElement),
    );
    expect(wordmark).not.toHaveAttribute("data-paused");
  });

  it("pauses while the page is hidden and resumes when visible again", () => {
    const { container } = render(<FeedApp />);
    const wordmark = container.querySelector(".wordmark") as HTMLElement;

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    try {
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(wordmark).toHaveAttribute("data-paused", "true");

      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(wordmark).not.toHaveAttribute("data-paused");
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  it("drives idle, scanning and done states around refresh outcomes", async () => {
    let resolveFetch: ((value: unknown) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<FeedApp />);
    const wordmark = container.querySelector(".wordmark") as HTMLElement;
    const sheen = wordmark.querySelector(".wordmark-sheen") as HTMLElement;
    expect(wordmark).toHaveAttribute("data-motion", "idle");

    fireEvent.click(screen.getByRole("button", { name: "刷新内容" }));
    expect(wordmark).toHaveAttribute("data-motion", "scanning");

    await act(async () => {
      resolveFetch?.({ ok: true, status: 200, json: async () => feed });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(wordmark).toHaveAttribute("data-motion", "done");

    act(() => {
      const animationEnd = new Event("animationend", { bubbles: true });
      Object.defineProperty(animationEnd, "animationName", {
        value: "wordmark-sheen-flash",
      });
      sheen.dispatchEvent(animationEnd);
    });
    expect(wordmark).toHaveAttribute("data-motion", "idle");

    fireEvent.click(screen.getByRole("button", { name: "刷新内容" }));
    expect(wordmark).toHaveAttribute("data-motion", "scanning");
    await act(async () => {
      resolveFetch?.({
        ok: false,
        status: 502,
        json: async () => ({ error: "翻译服务暂时不可用", code: "TRANSLATION_FAILED" }),
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(wordmark).toHaveAttribute("data-motion", "idle");
    expect(
      screen.getByText("可在左上角切换模型后重试"),
    ).toBeInTheDocument();
  });
});

describe("FeedApp keyword heat", () => {
  it("renders the cached keyword digest and sends it back on refresh", async () => {
    const keywords = [{ term: "AI 编程", postIds: ["techcrunch_7"] }];
    const cachedFeed: FeedResponse = {
      ...feed,
      keywords,
      keywordCacheVersion: keywordCacheVersion(),
      feedSignature: "f_cached",
    };
    localStorage.setItem(FEED_STORAGE_KEY, JSON.stringify(cachedFeed));
    const sent: { body?: { cachedKeywords?: unknown } } = {};
    const fetchMock = vi.fn(async (...args: Parameters<typeof fetch>) => {
      sent.body = JSON.parse(String(args[1]?.body)) as {
        cachedKeywords?: unknown;
      };
      return { ok: true, status: 200, json: async () => cachedFeed };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<FeedApp />);

    expect(container.querySelector(".keyword-heat-title")).toHaveTextContent(
      "今日关键 · AI 编程",
    );

    fireEvent.click(screen.getByRole("button", { name: "刷新内容" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(sent.body?.cachedKeywords).toEqual({
      feedSignature: "f_cached",
      cacheVersion: keywordCacheVersion(),
      keywords,
    });
  });
});

describe("FeedApp model selector", () => {
  it("opens the model menu, persists the selection, and sends it on refresh", async () => {
    const fetchMock = vi.fn(async (...args: Parameters<typeof fetch>) => {
      void args;
      return {
        ok: true,
        status: 200,
        json: async () => ({ ...feed, model: "qwen4-max" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<FeedApp />);
    const trigger = screen.getByRole("button", { name: /切换模型/ });
    const selector = container.querySelector(".model-selector") as HTMLElement;

    expect(trigger).toHaveAttribute(
      "aria-label",
      `切换模型，当前 ${DEFAULT_DASHSCOPE_MODEL}`,
    );
    expect(selector).toHaveAttribute("data-motion", "idle");

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    expect(selector).toHaveAttribute("data-motion", "menu");
    expect(within(menu).getAllByRole("menuitemradio")).toHaveLength(
      MODEL_OPTIONS.length,
    );
    expect(
      within(menu).getByRole("menuitemradio", {
        name: /deepseek-v4\.1-flash-1214/,
      }),
    ).toHaveAttribute("aria-checked", "true");
    expect(within(menu).queryByText("当前")).toBeNull();

    fireEvent.click(
      within(menu).getByRole("menuitemradio", { name: /qwen4-max/ }),
    );
    expect(localStorage.getItem(MODEL_STORAGE_KEY)).toBe("qwen4-max");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveAttribute("aria-label", "切换模型，当前 qwen4-max");

    fireEvent.click(screen.getByRole("button", { name: "刷新内容" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      model?: string;
    };
    expect(sent.model).toBe("qwen4-max");
  });

  it("moves the menu highlight with pointer hover and returns it on leave", () => {
    const { container } = render(<FeedApp />);
    fireEvent.click(screen.getByRole("button", { name: /切换模型/ }));
    const menu = screen.getByRole("menu");
    const items = within(menu).getAllByRole("menuitemradio");
    const highlight = container.querySelector(
      ".model-menu-highlight",
    ) as HTMLElement;

    expect(items[1].style.animationDelay).toBe("65ms");
    expect(items[2].style.animationDelay).toBe("90ms");
    expect(highlight.style.transform).toBe("translateY(0px)");
    expect(items[0]).toHaveAttribute("data-active", "true");

    fireEvent.pointerEnter(items[2]);
    expect(highlight.style.transform).toBe("translateY(88px)");
    expect(items[2]).toHaveAttribute("data-active", "true");
    expect(items[0]).not.toHaveAttribute("data-active");

    fireEvent.pointerLeave(
      container.querySelector(".model-menu-list-wrap") as HTMLElement,
    );
    expect(highlight.style.transform).toBe("translateY(0px)");
    expect(items[0]).toHaveAttribute("data-active", "true");
  });

  it("supports keyboard navigation and Escape in the model menu", () => {
    render(<FeedApp />);
    const trigger = screen.getByRole("button", { name: /切换模型/ });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items[0]).toHaveFocus();

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(items[items.length - 1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("reconciles a stale stored model with the server response", async () => {
    localStorage.setItem(MODEL_STORAGE_KEY, "retired-model");
    const fetchMock = vi.fn(async (...args: Parameters<typeof fetch>) => {
      void args;
      return {
        ok: true,
        status: 200,
        json: async () => ({ ...feed, model: "deepseek-v4.1-flash-1017" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<FeedApp />);

    fireEvent.click(screen.getByRole("button", { name: "刷新内容" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(localStorage.getItem(MODEL_STORAGE_KEY)).toBe(
      "deepseek-v4.1-flash-1017",
    );
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      model?: string;
    };
    expect(sent.model).toBeUndefined();
  });

  it("shows the server-selected model when nothing is stored locally", () => {
    localStorage.setItem(
      FEED_STORAGE_KEY,
      JSON.stringify({ ...feed, model: "kimi-k3.1-pro" }),
    );
    render(<FeedApp />);
    expect(screen.getByRole("button", { name: /切换模型/ })).toHaveAttribute(
      "aria-label",
      "切换模型，当前 kimi-k3.1-pro",
    );
  });
});
