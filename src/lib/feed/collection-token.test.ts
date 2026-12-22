import { afterEach, describe, expect, it, vi } from "vitest";

import { feedFingerprint, translationCacheVersion } from "./cache-protocol";
import {
  createCollectionToken,
  verifiesCollectionToken,
} from "./collection-token";

const posts = [
  {
    id: "hn_1",
    subreddit: "Show HN",
    title: "AI startup launch",
    author: "founder",
    permalink: "https://example.com/launch",
    publishedAt: "2026-07-21T09:00:00.000Z",
    updatedAt: "2026-07-21T09:00:00.000Z",
    body: "A concrete product description for a customer workflow.",
    thumbnailUrl: null,
    source: "hackernews" as const,
    isNew: true,
  },
];

describe("collection token", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("binds the complete collected payload before it can reach the translation model", () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "test-signing-key");
    const collection = {
      fetchedAt: "2026-07-21T10:00:00.000Z",
      source: "hackernews" as const,
      posts,
      feedSignature: feedFingerprint(posts),
      translationCacheVersion: translationCacheVersion(),
    };
    const token = createCollectionToken(collection, Date.parse("2026-07-21T10:01:00.000Z"));

    expect(
      verifiesCollectionToken(
        { ...collection, collectionToken: token },
        Date.parse("2026-07-21T10:02:00.000Z"),
      ),
    ).toBe(true);
    expect(
      verifiesCollectionToken(
        {
          ...collection,
          posts: [{ ...posts[0], body: "Client-modified content" }],
          collectionToken: token,
        },
        Date.parse("2026-07-21T10:02:00.000Z"),
      ),
    ).toBe(false);
    expect(
      verifiesCollectionToken(
        {
          ...collection,
          translationCacheVersion: "different-model",
          collectionToken: token,
        },
        Date.parse("2026-07-21T10:02:00.000Z"),
      ),
    ).toBe(false);
  });
});
