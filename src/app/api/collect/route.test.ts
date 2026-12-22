import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  hackerNewsFetchPosts: vi.fn(),
  techCrunchFetchPosts: vi.fn(),
  githubFetchPosts: vi.fn(),
  productHuntFetchPosts: vi.fn(),
}));

vi.mock("@/lib/hacker-news/provider", () => ({
  HackerNewsProvider: class HackerNewsProvider {
    fetchPosts = mocks.hackerNewsFetchPosts;
  },
}));
vi.mock("@/lib/techcrunch/provider", () => ({
  TechCrunchProvider: class TechCrunchProvider {
    fetchPosts = mocks.techCrunchFetchPosts;
  },
}));
vi.mock("@/lib/github/provider", () => ({
  GitHubProvider: class GitHubProvider {
    fetchPosts = mocks.githubFetchPosts;
  },
}));
vi.mock("@/lib/enrichment/external-page", () => ({
  enrichSelectedPosts: vi.fn(async (posts: unknown[]) => posts),
}));

vi.mock("@/lib/product-hunt/provider", () => ({
  ProductHuntProvider: class ProductHuntProvider {
    fetchPosts = mocks.productHuntFetchPosts;
  },
}));

import { POST } from "./route";

const originalEnvironment = {
  accessCode: process.env.PREDDIT_ACCESS_CODE,
  productHuntToken: process.env.PRODUCT_HUNT_TOKEN,
  dashscopeApiKey: process.env.DASHSCOPE_API_KEY,
};

const post = (id: string, source: "hackernews" | "techcrunch" | "github") => ({
  id,
  subreddit: source === "techcrunch" ? "Startups" : "Hacker News",
  title: "AI startup launches a customer workflow product",
  author: "founder",
  permalink: `https://example.com/${id}`,
  publishedAt: "2026-07-21T09:00:00.000Z",
  updatedAt: "2026-07-21T09:00:00.000Z",
  body: "A concrete customer workflow, pricing, and launch detail.",
  thumbnailUrl: null,
  source,
  sourceScore: 10,
});

describe("POST /api/collect", () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    process.env.PREDDIT_ACCESS_CODE = "";
    delete process.env.PRODUCT_HUNT_TOKEN;
    delete process.env.DASHSCOPE_API_KEY;
    mocks.hackerNewsFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-21T10:00:00.000Z",
      source: "hackernews",
      posts: [post("hn_1", "hackernews")],
    });
    mocks.techCrunchFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-21T10:00:00.000Z",
      source: "techcrunch",
      posts: [post("tc_1", "techcrunch")],
    });
    mocks.githubFetchPosts.mockResolvedValue({
      fetchedAt: "2026-07-21T10:00:00.000Z",
      source: "github",
      posts: [post("gh_1", "github")],
    });
  });

  afterEach(() => {
    if (originalEnvironment.accessCode === undefined) {
      delete process.env.PREDDIT_ACCESS_CODE;
    } else {
      process.env.PREDDIT_ACCESS_CODE = originalEnvironment.accessCode;
    }
    if (originalEnvironment.productHuntToken === undefined) {
      delete process.env.PRODUCT_HUNT_TOKEN;
    } else {
      process.env.PRODUCT_HUNT_TOKEN = originalEnvironment.productHuntToken;
    }
    if (originalEnvironment.dashscopeApiKey === undefined) {
      delete process.env.DASHSCOPE_API_KEY;
    } else {
      process.env.DASHSCOPE_API_KEY = originalEnvironment.dashscopeApiKey;
    }
  });

  it("combines active sources and marks locally seen posts as continuing", async () => {
    const response = await POST(
      new Request("https://preddit.test/api/collect", {
        method: "POST",
        body: JSON.stringify({ seenIds: ["hn_1"] }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      posts: Array<{ id: string; isNew?: boolean }>;
      source: string;
      sourceStatus: Array<{ source: string; available: boolean }>;
      collectionToken: string | null;
    };
    expect(body.source).toBe("mixed");
    expect(body.posts.find((item) => item.id === "hn_1")?.isNew).toBe(false);
    expect(body.posts.find((item) => item.id === "tc_1")?.isNew).toBe(true);
    expect(body.sourceStatus).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "hackernews", available: true }),
        expect.objectContaining({ source: "techcrunch", available: true }),
        expect.objectContaining({ source: "github", available: true }),
      ]),
    );
    expect(body.collectionToken).toBeNull();
  });

  it("requires the configured access code before upstream collection", async () => {
    process.env.PREDDIT_ACCESS_CODE = "correct-code";

    const response = await POST(
      new Request("https://preddit.test/api/collect", {
        method: "POST",
        body: "{}",
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.hackerNewsFetchPosts).not.toHaveBeenCalled();
  });
});
