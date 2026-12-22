import { describe, expect, it } from "vitest";

import type { RedditPost, RedditPostSource, RedditProvider } from "../reddit/types";
import {
  collectPosts,
  FEED_RESULT_LIMIT,
  isDecisionRelevant,
  type SourceProviderConfig,
} from "./collection";

const now = new Date("2026-07-21T12:00:00.000Z");

const post = (
  id: string,
  source: RedditPostSource,
  overrides: Partial<RedditPost> = {},
): RedditPost => ({
  id,
  subreddit: source === "techcrunch" ? "Startups" : "Hacker News",
  title: "AI startup launches a customer workflow product",
  author: "founder",
  permalink: `https://example.com/${id}`,
  publishedAt: "2026-07-21T10:00:00.000Z",
  updatedAt: "2026-07-21T10:00:00.000Z",
  body: "The launch names a customer workflow, pricing, and an early product result.",
  thumbnailUrl: null,
  source,
  sourceScore: 10,
  commentCount: 2,
  ...overrides,
});

const provider = (
  source: RedditPostSource,
  posts: RedditPost[],
): SourceProviderConfig => ({
  source,
  provider: {
    async fetchPosts() {
      return {
        fetchedAt: now.toISOString(),
        source,
        posts,
      };
    },
  },
});

describe("external signal collection", () => {
  it("filters generic popularity and retains concrete startup signals", async () => {
    const generic = post("hn_generic", "hackernews", {
      title: "A general story everyone is discussing",
      body: "",
      sourceScore: 10_000,
      commentCount: 2_000,
    });
    const launch = post("hn_launch", "hackernews", { sourceScore: 1 });

    expect(isDecisionRelevant(generic)).toBe(false);
    const result = await collectPosts([provider("hackernews", [generic, launch])], [], now);

    expect(result.posts.map((item) => item.id)).toEqual(["hn_launch"]);
  });

  it("prioritizes unseen discoveries while retaining a defensible item from another source", async () => {
    const continuing = post("hn_continuing", "hackernews");
    const discovery = post("hn_discovery", "hackernews", {
      title: "AI startup launches a new pricing workflow",
    });
    const editorial = post("tc_funding", "techcrunch", {
      title: "Startup raises a seed round for an AI customer platform",
      body: "The company announced a $4m seed round after customer revenue growth.",
    });

    const result = await collectPosts(
      [
        provider("hackernews", [continuing, discovery]),
        provider("techcrunch", [editorial]),
      ],
      [continuing.id],
      now,
    );

    expect(result.posts.find((item) => item.id === continuing.id)?.isNew).toBe(false);
    expect(result.posts.find((item) => item.id === discovery.id)?.isNew).toBe(true);
    expect(result.posts.find((item) => item.id === editorial.id)?.isNew).toBe(true);
    expect(result.sourceStatus).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "hackernews", available: true }),
        expect.objectContaining({ source: "techcrunch", selected: 1, available: true }),
      ]),
    );
  });

  it("caps the feed while keeping a healthy source diverse", async () => {
    const hn = Array.from({ length: 24 }, (_, index) =>
      post(`hn_${index}`, "hackernews", {
        title: `AI startup launches customer workflow ${index}`,
        sourceScore: 100 - index,
      }),
    );
    const editorial = post("tc_1", "techcrunch", {
      title: "Startup raises a seed round for an AI product",
      body: "The company announced a $5m seed round with customer and revenue detail.",
    });

    const result = await collectPosts(
      [provider("hackernews", hn), provider("techcrunch", [editorial])],
      [],
      now,
    );

    expect(result.posts).toHaveLength(FEED_RESULT_LIMIT);
    expect(result.posts.some((item) => item.id === editorial.id)).toBe(true);
  });

  it("ignores keyword matches that only appear inside URLs", () => {
    const mathPaper = post("hn_math", "hackernews", {
      title: "The rank conjecture of Birch and Swinnerton-Dyer for elliptic curves over Q",
      body: "https://github.com/openai/math/tree/82134501",
      sourceScore: 296,
      commentCount: 236,
    });

    expect(isDecisionRelevant(mathPaper)).toBe(false);
  });

  it("rejects generic Ask HN questions without a commercial signal", () => {
    const ask = post("hn_ask", "hackernews", {
      title: "Ask HN: Intentional Typos on HN?",
      body: "Is anyone noticing an uptick of odd typos? Some users think an llm is involved in writing product feedback with odd spelling.",
      sourceScore: 96,
      commentCount: 181,
    });

    expect(isDecisionRelevant(ask)).toBe(false);
  });

  it("keeps topic-filtered GitHub projects with a description", () => {
    const repo = post("github_1", "github", {
      title: "acme/local-llm-ui",
      body: "A local chat interface for GGUF models without API keys.",
      subreddit: "AI projects",
      sourceScore: 40,
      commentCount: 4,
    });

    expect(isDecisionRelevant(repo)).toBe(true);
  });

  it("rejects generic AI chatter without a product cue", () => {
    const chatter = post("hn_chatter", "hackernews", {
      title: "Ask HN: Intentional Typos on HN?",
      body: "Is anyone noticing an uptick of odd typos? Someone mentioned llm hallucinations too.",
      sourceScore: 96,
      commentCount: 181,
    });

    expect(isDecisionRelevant(chatter)).toBe(false);
  });

  it("keeps available sources when another source fails", async () => {
    const unavailable: SourceProviderConfig = {
      source: "github",
      provider: {
        async fetchPosts(): Promise<Awaited<ReturnType<RedditProvider["fetchPosts"]>>> {
          throw new Error("upstream unavailable");
        },
      },
    };

    const result = await collectPosts(
      [provider("hackernews", [post("hn_1", "hackernews")]), unavailable],
      [],
      now,
    );

    expect(result.posts).toHaveLength(1);
    expect(result.sourceStatus).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "github", available: false, received: 0 }),
      ]),
    );
  });
});
