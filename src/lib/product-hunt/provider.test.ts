import { describe, expect, it, vi } from "vitest";

import { ProductHuntError, ProductHuntProvider } from "./provider";

describe("ProductHuntProvider", () => {
  it("uses the opt-in GraphQL API and normalizes product launches", async () => {
    const fetcher = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return Response.json({
        data: {
          posts: {
            edges: [
              {
                node: {
                  id: "launch_1",
                  name: "Workflow AI",
                  tagline: "An AI workflow assistant",
                  description: "Built for startup customer support teams.",
                  url: "https://www.producthunt.com/posts/workflow-ai",
                  createdAt: "2026-07-21T10:00:00Z",
                  votesCount: 88,
                  commentsCount: 9,
                },
              },
            ],
          },
        },
      });
    });
    const provider = new ProductHuntProvider("token", fetcher as typeof fetch);

    const result = await provider.fetchPosts();

    const [, init] = fetcher.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({ Authorization: "Bearer token" });
    expect(JSON.parse(String(init?.body)).query).toContain("posts(first: 12)");
    expect(result.posts).toEqual([
      expect.objectContaining({
        id: "producthunt_launch_1",
        source: "producthunt",
        body: "An AI workflow assistant\n\nBuilt for startup customer support teams.",
        sourceScore: 88,
      }),
    ]);
  });

  it("treats GraphQL errors as a typed unavailable source", async () => {
    const provider = new ProductHuntProvider(
      "token",
      (async () => Response.json({ errors: [{ message: "secret" }] })) as typeof fetch,
    );

    await expect(provider.fetchPosts()).rejects.toEqual(
      expect.objectContaining<Partial<ProductHuntError>>({ status: 502 }),
    );
  });
});
