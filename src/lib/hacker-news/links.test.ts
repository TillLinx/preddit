import { describe, expect, it, vi } from "vitest";

import { resolveHackerNewsOutboundUrl } from "./links";

describe("resolveHackerNewsOutboundUrl", () => {
  it("replaces a cached HN discussion link with the story's external URL", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ url: "https://example.com/story" }),
    ) as unknown as typeof fetch;

    await expect(
      resolveHackerNewsOutboundUrl(
        "hn_123",
        "https://news.ycombinator.com/item?id=123",
        fetcher,
        "https://hn.test/v0",
      ),
    ).resolves.toBe("https://example.com/story");
    expect(fetcher).toHaveBeenCalledWith(
      "https://hn.test/v0/item/123.json",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("does not fetch when the feed already contains an external URL", async () => {
    const fetcher = vi.fn();

    await expect(
      resolveHackerNewsOutboundUrl(
        "hn_123",
        "https://example.com/current",
        fetcher as unknown as typeof fetch,
      ),
    ).resolves.toBe("https://example.com/current");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps the discussion URL when the story has no safe external URL", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ url: "javascript:alert(1)" }),
    ) as unknown as typeof fetch;
    const discussionUrl = "https://news.ycombinator.com/item?id=123";

    await expect(
      resolveHackerNewsOutboundUrl(
        "hn_123",
        discussionUrl,
        fetcher,
        "https://hn.test/v0",
      ),
    ).resolves.toBe(discussionUrl);
  });

  it("keeps the cached URL when lookup fails", async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    const discussionUrl = "https://news.ycombinator.com/item?id=123";

    await expect(
      resolveHackerNewsOutboundUrl(
        "hn_123",
        discussionUrl,
        fetcher,
        "https://hn.test/v0",
      ),
    ).resolves.toBe(discussionUrl);
  });

  it("never returns an unsafe cached URL", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ url: "javascript:alert(2)" }),
    ) as unknown as typeof fetch;

    await expect(
      resolveHackerNewsOutboundUrl(
        "hn_123",
        "javascript:alert(1)",
        fetcher,
        "https://hn.test/v0",
      ),
    ).resolves.toBe("https://news.ycombinator.com/item?id=123");
  });
});
