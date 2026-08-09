import { describe, expect, it } from "vitest";

import {
  buildRedditRssUrl,
  parseRedditFeed,
  RedditRssError,
  RedditRssProvider,
} from "./rss";

const feed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <updated>2026-07-18T11:14:30+00:00</updated>
  <entry>
    <author><name>/u/founder</name></author>
    <category term="startups" label="r/startups" />
    <content type="html">&lt;div&gt;&lt;p&gt;I built a useful tool.&lt;/p&gt;&lt;p&gt;&lt;a href="https://www.reddit.com/r/startups/comments/abc/comments/"&gt;comments&lt;/a&gt;&lt;/p&gt;&lt;/div&gt;</content>
    <id>t3_abc</id>
    <media:thumbnail url="https://preview.redd.it/preview.png" />
    <link href="https://www.reddit.com/r/startups/comments/abc/useful_tool/" />
    <updated>2026-07-18T10:00:00+00:00</updated>
    <published>2026-07-18T09:30:00+00:00</published>
    <title>A useful tool</title>
  </entry>
</feed>`;

describe("parseRedditFeed", () => {
  it("normalizes Atom entries and removes Reddit feed chrome from the body", () => {
    expect(parseRedditFeed(feed)).toEqual({
      fetchedAt: "2026-07-18T11:14:30+00:00",
      source: "rss",
      posts: [
        {
          id: "t3_abc",
          subreddit: "startups",
          title: "A useful tool",
          author: "/u/founder",
          permalink:
            "https://www.reddit.com/r/startups/comments/abc/useful_tool/",
          publishedAt: "2026-07-18T09:30:00+00:00",
          updatedAt: "2026-07-18T10:00:00+00:00",
          body: "I built a useful tool.",
          thumbnailUrl: "https://preview.redd.it/preview.png",
          source: "rss",
        },
      ],
    });
  });

  it("returns an empty post list for a valid feed without entries", () => {
    expect(
      parseRedditFeed(
        '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><updated>2026-07-18T00:00:00Z</updated></feed>',
      ),
    ).toEqual({
      fetchedAt: "2026-07-18T00:00:00Z",
      source: "rss",
      posts: [],
    });
  });
});

describe("buildRedditRssUrl", () => {
  it("builds one combined feed URL to minimize anonymous requests", () => {
    expect(buildRedditRssUrl(["startups", "SaaS"], 50)).toBe(
      "https://www.reddit.com/r/startups+SaaS/.rss?limit=50",
    );
  });
});

describe("RedditRssProvider", () => {
  it("uses a descriptive user agent and parses a successful response", async () => {
    const fetcher = async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init).toMatchObject({
        headers: { "User-Agent": "preddit-rss/0.1" },
        next: { revalidate: 600 },
      });
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response(feed, {
        status: 200,
        headers: { "Content-Type": "application/atom+xml" },
      });
    };

    const provider = new RedditRssProvider(
      "https://www.reddit.com/r/startups/.rss",
      fetcher,
    );

    await expect(provider.fetchPosts()).resolves.toMatchObject({
      posts: [{ id: "t3_abc" }],
    });
  });

  it("surfaces Reddit rate limits as a typed provider error", async () => {
    const provider = new RedditRssProvider(
      "https://www.reddit.com/r/startups/.rss",
      async () => new Response(null, { status: 429 }),
    );

    await expect(provider.fetchPosts()).rejects.toMatchObject({
      name: "RedditRssError",
      status: 429,
    });
  });

  it("normalizes network failures to a gateway timeout provider error", async () => {
    const provider = new RedditRssProvider(
      "https://www.reddit.com/r/startups/.rss",
      async () => {
        throw new TypeError("network unavailable");
      },
    );

    await expect(provider.fetchPosts()).rejects.toEqual(
      expect.objectContaining<Partial<RedditRssError>>({
        name: "RedditRssError",
        status: 504,
      }),
    );
  });
});
