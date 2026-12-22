import { describe, expect, it, vi } from "vitest";

import type { RedditPost } from "../reddit/types";
import {
  enrichSelectedPosts,
  extractPageMetadata,
  fetchPageMetadata,
  isPublicIpAddress,
  resolvePublicAddress,
} from "./external-page";

const makePost = (overrides: Partial<RedditPost> = {}): RedditPost => ({
  id: "hn_1",
  subreddit: "Hacker News",
  title: "Show HN: A small studio tool",
  author: "founder",
  permalink: "https://news.example.com/post",
  publishedAt: "2026-12-19T09:00:00.000Z",
  updatedAt: "2026-12-19T09:00:00.000Z",
  body: "",
  thumbnailUrl: null,
  source: "hackernews",
  ...overrides,
});

describe("external page metadata", () => {
  it("classifies private and public IP addresses", () => {
    expect(isPublicIpAddress("127.0.0.1")).toBe(false);
    expect(isPublicIpAddress("10.0.0.5")).toBe(false);
    expect(isPublicIpAddress("172.16.0.1")).toBe(false);
    expect(isPublicIpAddress("192.168.1.1")).toBe(false);
    expect(isPublicIpAddress("169.254.1.1")).toBe(false);
    expect(isPublicIpAddress("100.64.0.1")).toBe(false);
    expect(isPublicIpAddress("8.8.8.8")).toBe(true);
    expect(isPublicIpAddress("::1")).toBe(false);
    expect(isPublicIpAddress("fc00::1")).toBe(false);
    expect(isPublicIpAddress("fe80::1")).toBe(false);
    expect(isPublicIpAddress("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIpAddress("2606:4700::1111")).toBe(true);
  });

  it("extracts og metadata and a bounded excerpt", () => {
    const html = `<html><head><title>Fallback title</title>
      <meta property="og:title" content="Acme raises &amp; ships" />
      <meta name="description" content="An invoice tool for studios." />
      </head><body><nav>menu item</nav><article><p>${"Long paragraph text. ".repeat(80)}</p></article></body></html>`;

    const meta = extractPageMetadata(html);

    expect(meta?.title).toBe("Acme raises & ships");
    expect(meta?.description).toBe("An invoice tool for studios.");
    expect(meta?.excerpt.length).toBeLessThanOrEqual(400);
    expect(meta?.excerpt).not.toContain("menu item");
  });

  it("rejects private hosts and non-HTML responses", async () => {
    await expect(resolvePublicAddress("127.0.0.1")).resolves.toBeNull();
    await expect(resolvePublicAddress("localhost")).resolves.toBeNull();
    await expect(resolvePublicAddress("::1")).resolves.toBeNull();

    const resolve = vi.fn(async () => ({ address: "93.184.216.34", family: 4 as const }));
    const request = vi.fn(async () => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body: Buffer.from("{}"),
    }));

    await expect(
      fetchPageMetadata("https://news.example.com/post", { resolve, request }),
    ).resolves.toBeNull();
    expect(request).toHaveBeenCalledOnce();
  });

  it("follows redirects only after re-validating each hop", async () => {
    const resolve = vi.fn(async (hostname: string) =>
      hostname === "internal.example"
        ? null
        : { address: "93.184.216.34", family: 4 as const },
    );
    const request = vi.fn(async () => ({
      status: 302,
      headers: { location: "https://internal.example/secret" },
      body: Buffer.alloc(0),
    }));

    await expect(
      fetchPageMetadata("https://news.example.com/post", { resolve, request }),
    ).resolves.toBeNull();

    expect(resolve).toHaveBeenCalledWith("news.example.com");
    expect(resolve).toHaveBeenCalledWith("internal.example");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("pins the request to the validated address", async () => {
    const resolve = vi.fn(async () => ({ address: "93.184.216.34", family: 4 as const }));
    const request = vi.fn(async (...args: [URL, string, 4 | 6, number]) => {
      void args;
      return {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: Buffer.from(
          `<html><head><meta property="og:description" content="A small studio tool."></head><body><p>We built invoice matching for studios.</p></body></html>`,
        ),
      };
    });

    const meta = await fetchPageMetadata("https://news.example.com/post", {
      resolve,
      request,
    });

    expect(request.mock.calls[0][0]).toBeInstanceOf(URL);
    expect(request.mock.calls[0][1]).toBe("93.184.216.34");
    expect(meta?.description).toBe("A small studio tool.");
    expect(meta?.excerpt).toContain("invoice matching");
  });

  it("skips blocked hosts before resolving", async () => {
    const resolve = vi.fn(async () => ({ address: "93.184.216.34", family: 4 as const }));
    const request = vi.fn();

    await expect(
      fetchPageMetadata("https://github.com/acme/tool", { resolve, request }),
    ).resolves.toBeNull();
    await expect(
      fetchPageMetadata("https://news.ycombinator.com/item?id=1", { resolve, request }),
    ).resolves.toBeNull();
    expect(resolve).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});

describe("enrichSelectedPosts", () => {
  it("fills short-body external posts and skips blocked or substantial ones", async () => {
    const request = vi.fn(async () => ({
      status: 200,
      headers: { "content-type": "text/html" },
      body: Buffer.from(
        `<html><head><meta property="og:description" content="Studio invoice reconciliation."></head><body><p>We built invoice matching for small studios.</p></body></html>`,
      ),
    }));
    const resolve = vi.fn(async () => ({ address: "93.184.216.34", family: 4 as const }));
    const posts = [
      makePost({ id: "hn_a", permalink: "https://news.example.com/a", body: "" }),
      makePost({ id: "hn_b", permalink: "https://github.com/acme/tool", body: "" }),
      makePost({
        id: "hn_c",
        permalink: "https://news.example.com/c",
        body: "x".repeat(200),
      }),
    ];

    const result = await enrichSelectedPosts(posts, { resolve, request });

    expect(result[0].body).toContain("Studio invoice reconciliation.");
    expect(result[1].body).toBe("");
    expect(result[2].body).toBe("x".repeat(200));
    expect(request).toHaveBeenCalledTimes(1);
  });
});
