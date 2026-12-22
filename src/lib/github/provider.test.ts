import { describe, expect, it, vi } from "vitest";

import { GitHubError, GitHubProvider } from "./provider";

describe("GitHubProvider", () => {
  it("searches multiple AI topics in parallel and normalizes viable projects", async () => {
    const fetcher = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return Response.json({
        items: [
          {
            id: 42,
            full_name: "acme/agent-workflow",
            description: "An AI workflow tool for startup teams.",
            html_url: "https://github.com/acme/agent-workflow",
            created_at: "2026-07-20T10:00:00Z",
            updated_at: "2026-07-21T10:00:00Z",
            stargazers_count: 25,
            forks_count: 3,
            owner: { login: "acme" },
          },
          {
            id: 44,
            full_name: "someone/awesome-ai",
            description: "A curated awesome list of every AI tool.",
            html_url: "https://github.com/someone/awesome-ai",
            created_at: "2026-07-20T10:00:00Z",
            updated_at: "2026-07-21T10:00:00Z",
            stargazers_count: 900,
            forks_count: 100,
            owner: { login: "someone" },
          },
          {
            id: 45,
            full_name: "tiny/no-description",
            description: "short",
            html_url: "https://github.com/tiny/no-description",
            created_at: "2026-07-20T10:00:00Z",
            updated_at: "2026-07-21T10:00:00Z",
            stargazers_count: 500,
            forks_count: 10,
            owner: { login: "tiny" },
          },
          { id: 43, full_name: "ignored", html_url: "javascript:alert(1)" },
        ],
      });
    });
    const provider = new GitHubProvider(
      "token",
      fetcher as typeof fetch,
      () => new Date("2026-07-21T12:00:00.000Z"),
    );

    const result = await provider.fetchPosts();

    expect(fetcher).toHaveBeenCalledTimes(3);
    const queries = fetcher.mock.calls.map(([url]) =>
      new URL(String(url)).searchParams.get("q"),
    );
    expect(queries[0]).toBe("topic:artificial-intelligence created:>=2026-07-07");
    expect(queries).toEqual(
      expect.arrayContaining(["topic:llm created:>=2026-07-07", "topic:ai-agents created:>=2026-07-07"]),
    );
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer token",
    });
    expect(result.posts).toEqual([
      expect.objectContaining({
        id: "github_42",
        source: "github",
        subreddit: "AI projects",
        sourceScore: 25,
        commentCount: 3,
      }),
    ]);
  });

  it("retains upstream statuses without response body details", async () => {
    const provider = new GitHubProvider(
      undefined,
      (async () => new Response("secret", { status: 403 })) as typeof fetch,
    );

    await expect(provider.fetchPosts()).rejects.toEqual(
      expect.objectContaining<Partial<GitHubError>>({ status: 403 }),
    );
  });
});
