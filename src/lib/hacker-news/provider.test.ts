import { describe, expect, it, vi } from "vitest";

import { HackerNewsError, HackerNewsProvider } from "./provider";

const apiBase = "https://hn.test/v0";

const jsonResponse = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

interface FeedIds {
  top?: number[];
  best?: number[];
  newest?: number[];
  ask?: number[];
  show?: number[];
}

const fetcherFor = (
  items: Record<number, unknown>,
  {
    top = [1, 2, 3],
    best = [],
    newest = [],
    ask = [4],
    show = [5],
  }: FeedIds = {},
): typeof fetch =>
  (async (input: string | URL | Request, init?: RequestInit) => {
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const url = String(input);
    if (url.endsWith("/topstories.json")) return jsonResponse(top);
    if (url.endsWith("/beststories.json")) return jsonResponse(best);
    if (url.endsWith("/newstories.json")) return jsonResponse(newest);
    if (url.endsWith("/askstories.json")) return jsonResponse(ask);
    if (url.endsWith("/showstories.json")) return jsonResponse(show);
    const match = url.match(/item\/(\d+)\.json$/);
    if (!match) return new Response(null, { status: 404 });
    return jsonResponse(items[Number(match[1])] ?? null);
  }) as typeof fetch;

describe("HackerNewsProvider", () => {
  it("maps official Firebase stories and cleans item HTML", async () => {
    const provider = new HackerNewsProvider(
      fetcherFor({
        1: {
          id: 1,
          by: "alice",
          title: "Show HN: a product builder",
          url: "https://example.com/product",
          text: "<p>Hello <strong>world</strong>.</p><p><a href='https://example.com'>Read more</a></p>",
          time: 1_700_000_000,
          score: 10,
        },
        2: { id: 2, by: "bob", title: "General news", time: 1_700_000_001, score: 100 },
        3: { id: 3, title: "Deleted", time: 1_700_000_002, deleted: true },
        4: { id: 4, by: "cara", title: "Ask HN: How do users find my startup?", time: 1_700_000_003, score: 1 },
        5: { id: 5, by: "dan", title: "Show HN: an AI agent", time: 1_700_000_004, score: 2 },
      }),
      apiBase,
    );

    const result = await provider.fetchPosts();
    expect(result).toMatchObject({ source: "hackernews" });
    expect(result.posts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "hn_5",
          subreddit: "Show HN",
          author: "dan",
          permalink: "https://news.ycombinator.com/item?id=5",
          source: "hackernews",
        }),
        expect.objectContaining({ id: "hn_4", subreddit: "Ask HN" }),
      ]),
    );
    expect(result.posts.find((post) => post.id === "hn_1")?.body).toBe("Hello world.\nRead more");
    expect(result.posts.find((post) => post.id === "hn_1")?.permalink).toBe(
      "https://example.com/product",
    );
    expect(result.posts).toHaveLength(4);
  });

  it("falls back to the HN discussion for missing or unsafe story URLs", async () => {
    const provider = new HackerNewsProvider(
      fetcherFor({
        1: {
          id: 1,
          title: "Ask HN: a question",
          time: 1_700_000_000,
        },
        2: {
          id: 2,
          title: "Unsafe URL",
          url: "javascript:alert(1)",
          time: 1_700_000_001,
        },
      }),
      apiBase,
    );

    const result = await provider.fetchPosts();

    expect(result.posts.find((post) => post.id === "hn_1")?.permalink).toBe(
      "https://news.ycombinator.com/item?id=1",
    );
    expect(result.posts.find((post) => post.id === "hn_2")?.permalink).toBe(
      "https://news.ycombinator.com/item?id=2",
    );
  });

  it("puts relevant AI, startup, product, and user-question stories ahead of general popularity", async () => {
    const provider = new HackerNewsProvider(
      fetcherFor({
        1: { id: 1, title: "General story", time: 1_700_000_000, score: 1_000 },
        2: { id: 2, title: "Launching an AI product for startup founders", time: 1_700_000_001, score: 1 },
        3: { id: 3, title: "Another general story", time: 1_700_000_002, score: 500 },
        4: { id: 4, title: "Ask HN: How do I get user feedback?", time: 1_700_000_003, score: 2 },
        5: { id: 5, title: "Show HN: a tiny tool", time: 1_700_000_004, score: 3 },
      }),
      apiBase,
    );

    const result = await provider.fetchPosts();
    expect(result.posts.map((post) => post.id)).toEqual([
      "hn_2",
      "hn_4",
      "hn_5",
      "hn_1",
      "hn_3",
    ]);
  });

  it("keeps Ask, Show, and new-story coverage when popular Top stories would otherwise dominate", async () => {
    const topIds = Array.from({ length: 20 }, (_, index) => index + 1);
    const bestIds = [101, 102, 103];
    const newIds = [201, 202, 203];
    const askIds = [301, 302, 303];
    const showIds = [401, 402, 403];
    const provider = new HackerNewsProvider(
      fetcherFor(
        Object.fromEntries(
          [...topIds, ...bestIds, ...newIds, ...askIds, ...showIds].map((id) => {
            const isBest = bestIds.includes(id);
            const isNew = newIds.includes(id);
            const isAsk = askIds.includes(id);
            const isShow = showIds.includes(id);
            return [
              id,
              {
                id,
                title: isAsk
                  ? `Ask HN: How do I find customers ${id}?`
                  : isShow
                    ? `Show HN: an AI product ${id}`
                    : isNew
                      ? `AI startup early signal ${id}`
                      : `AI startup product ${id}`,
                time: 1_700_000_000 + id,
                score: isBest ? 10_000 : isNew ? 1 : 1_000,
              },
            ];
          }),
        ),
        {
          top: topIds,
          best: bestIds,
          newest: newIds,
          ask: askIds,
          show: showIds,
        },
      ),
      apiBase,
    );

    const result = await provider.fetchPosts();
    const ids = result.posts.map((post) => post.id);

    expect(result.posts).toHaveLength(30);
    expect(ids).toEqual(expect.arrayContaining(newIds.map((id) => `hn_${id}`)));
    expect(ids).toEqual(expect.arrayContaining(askIds.map((id) => `hn_${id}`)));
    expect(ids).toEqual(expect.arrayContaining(showIds.map((id) => `hn_${id}`)));
    expect(ids).toContain("hn_101");
    expect(result.posts.find((post) => post.id === "hn_301")?.subreddit).toBe(
      "Ask HN",
    );
    expect(result.posts.find((post) => post.id === "hn_401")?.subreddit).toBe(
      "Show HN",
    );
  });

  it("keeps usable stories when an individual item request fails", async () => {
    const provider = new HackerNewsProvider(
      (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith("/topstories.json")) return jsonResponse([1, 2]);
        if (
          url.endsWith("/beststories.json") ||
          url.endsWith("/newstories.json") ||
          url.endsWith("/askstories.json") ||
          url.endsWith("/showstories.json")
        ) {
          return jsonResponse([]);
        }
        if (url.endsWith("/item/1.json")) return jsonResponse(null, 503);
        if (url.endsWith("/item/2.json")) {
          return jsonResponse({
            id: 2,
            title: "AI startup story",
            time: 1_700_000_000,
            score: 10,
          });
        }
        return new Response(null, { status: 404 });
      }) as typeof fetch,
      apiBase,
    );

    await expect(provider.fetchPosts()).resolves.toMatchObject({
      posts: [expect.objectContaining({ id: "hn_2" })],
    });
  });

  it("keeps usable stories when one story-list request fails", async () => {
    let bestStoriesRequested = false;
    const provider = new HackerNewsProvider(
      (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith("/topstories.json")) return jsonResponse([1]);
        if (url.endsWith("/beststories.json")) {
          bestStoriesRequested = true;
          return jsonResponse(null, 503);
        }
        if (
          url.endsWith("/newstories.json") ||
          url.endsWith("/askstories.json") ||
          url.endsWith("/showstories.json")
        ) {
          return jsonResponse([]);
        }
        if (url.endsWith("/item/1.json")) {
          return jsonResponse({
            id: 1,
            title: "AI startup story",
            time: 1_700_000_000,
            score: 10,
          });
        }
        return new Response(null, { status: 404 });
      }) as typeof fetch,
      apiBase,
    );

    const result = await provider.fetchPosts();

    expect(bestStoriesRequested).toBe(true);
    expect(result).toMatchObject({
      posts: [expect.objectContaining({ id: "hn_1" })],
    });
  });

  it("keeps a post channel stable when it moves between HN story lists", async () => {
    const item = {
      id: 1,
      title: "A community question without a HN prefix",
      time: 1_700_000_000,
      score: 10,
    };
    const askProvider = new HackerNewsProvider(
      fetcherFor({ 1: item }, { top: [], ask: [1], show: [] }),
      apiBase,
    );
    const topProvider = new HackerNewsProvider(
      fetcherFor({ 1: item }, { top: [1], ask: [], show: [] }),
      apiBase,
    );

    const [askResult, topResult] = await Promise.all([
      askProvider.fetchPosts(),
      topProvider.fetchPosts(),
    ]);

    expect(askResult.posts[0]?.subreddit).toBe("Hacker News");
    expect(topResult.posts[0]?.subreddit).toBe("Hacker News");
  });

  it("returns the bounded highest-ranked stories", async () => {
    const ids = Array.from({ length: 20 }, (_, index) => index + 1);
    const provider = new HackerNewsProvider(
      (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith("/topstories.json")) return jsonResponse(ids);
        if (
          url.endsWith("/beststories.json") ||
          url.endsWith("/newstories.json") ||
          url.endsWith("/askstories.json") ||
          url.endsWith("/showstories.json")
        ) {
          return jsonResponse([]);
        }
        const match = url.match(/item\/(\d+)\.json$/);
        const id = match ? Number(match[1]) : 0;
        return jsonResponse({
          id,
          title: `AI startup story ${id}`,
          time: 1_700_000_000 + id,
          score: id,
        });
      }) as typeof fetch,
      apiBase,
    );

    const result = await provider.fetchPosts();

    expect(result.posts).toHaveLength(20);
    expect(result.posts[0].id).toBe("hn_10");
    expect(result.posts.at(-1)?.id).toBe("hn_1");
  });

  it("preserves upstream HTTP statuses without exposing upstream response details", async () => {
    const provider = new HackerNewsProvider(
      (async () => new Response("upstream secret", { status: 429 })) as typeof fetch,
      apiBase,
    );

    await expect(provider.fetchPosts()).rejects.toEqual(
      expect.objectContaining<Partial<HackerNewsError>>({
        name: "HackerNewsError",
        status: 429,
        message: "Hacker News request failed with 429",
      }),
    );
  });

  it("normalizes network failures to a stable gateway error", async () => {
    const provider = new HackerNewsProvider(
      (async () => {
        throw new TypeError("network unavailable");
      }) as typeof fetch,
      apiBase,
    );

    await expect(provider.fetchPosts()).rejects.toMatchObject({
      name: "HackerNewsError",
      status: 504,
    });
  });

  it("enforces one deadline across the complete provider request", async () => {
    vi.useFakeTimers();
    const provider = new HackerNewsProvider(
      (() => new Promise<Response>(() => undefined)) as typeof fetch,
      apiBase,
    );

    const request = provider.fetchPosts();
    const expectation = expect(request).rejects.toMatchObject({
      name: "HackerNewsError",
      status: 504,
    });
    await vi.advanceTimersByTimeAsync(12_000);
    await expectation;
    vi.useRealTimers();
  });
});
