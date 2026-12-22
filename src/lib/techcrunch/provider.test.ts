import { describe, expect, it, vi } from "vitest";

import { TechCrunchError, TechCrunchProvider } from "./provider";

const rss = (title: string, link: string) => `<?xml version="1.0"?>
<rss><channel>
  <item>
    <title>${title}</title>
    <link>${link}</link>
    <creator>Reporter</creator>
    <pubDate>Mon, 21 Jul 2026 10:00:00 GMT</pubDate>
    <description><![CDATA[<p>A startup <strong>launched</strong> a customer workflow product.</p>]]></description>
  </item>
  <item><title>Invalid</title><link>javascript:alert(1)</link></item>
</channel></rss>`;

describe("TechCrunchProvider", () => {
  it("normalizes official RSS entries and strips feed HTML", async () => {
    const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      const url = String(input);
      const channel = url.includes("artificial-intelligence")
        ? "AI"
        : url.includes("venture")
          ? "Venture"
          : "Startups";
      return new Response(
        rss(`${channel} startup signal`, `https://techcrunch.example/${channel}`),
        { status: 200, headers: { "Content-Type": "application/rss+xml" } },
      );
    }) as typeof fetch;
    const provider = new TechCrunchProvider(fetcher);

    const result = await provider.fetchPosts();

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({ source: "techcrunch" });
    expect(result.posts).toHaveLength(3);
    expect(result.posts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "techcrunch",
          subreddit: "Startups",
          author: "Reporter",
          body: "A startup launched a customer workflow product.",
        }),
      ]),
    );
  });

  it("decodes HTML entities in feed titles", async () => {
    const fetcher = (async () =>
      new Response(
        rss("Shouldn&#8217;t &amp; won&#39;t fail", "https://techcrunch.example/entity"),
        { status: 200, headers: { "Content-Type": "application/rss+xml" } },
      )) as typeof fetch;

    const result = await new TechCrunchProvider(fetcher).fetchPosts();

    expect(result.posts[0]?.title).toBe("Shouldn’t & won't fail");
  });

  it("surfaces a typed failure when every configured feed is unavailable", async () => {
    const provider = new TechCrunchProvider(
      (async () => new Response("unavailable", { status: 503 })) as typeof fetch,
    );

    await expect(provider.fetchPosts()).rejects.toEqual(
      expect.objectContaining<Partial<TechCrunchError>>({ status: 503 }),
    );
  });
});
