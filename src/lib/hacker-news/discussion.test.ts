import { describe, expect, it } from "vitest";

import { HackerNewsDiscussionProvider } from "./discussion";

const apiBase = "https://hn.test/v0";
const jsonResponse = (value: unknown) => Response.json(value);

describe("HackerNewsDiscussionProvider", () => {
  it("returns the first three valid top-level comments in HN ranked order", async () => {
    const items: Record<number, unknown> = {
      100: { id: 100, type: "story", kids: [11, 12, 13, 14, 15] },
      11: { id: 11, type: "comment", by: "alice", text: "<p>First <b>point</b></p>" },
      12: { id: 12, type: "comment", by: "bob", text: "Second point" },
      13: { id: 13, type: "comment", deleted: true, text: "Deleted" },
      14: { id: 14, type: "comment", by: "cara", text: "Third point" },
      15: { id: 15, type: "comment", by: "dan", text: "Fourth point" },
    };
    const provider = new HackerNewsDiscussionProvider(
      (async (input: string | URL | Request) => {
        const match = String(input).match(/item\/(\d+)\.json$/);
        return jsonResponse(match ? items[Number(match[1])] ?? null : null);
      }) as typeof fetch,
      apiBase,
    );

    await expect(provider.fetchTopComments(100)).resolves.toEqual([
      { id: 11, author: "alice", text: "First point" },
      { id: 12, author: "bob", text: "Second point" },
      { id: 14, author: "cara", text: "Third point" },
    ]);
  });

  it("returns an empty discussion when the story has no comments", async () => {
    const provider = new HackerNewsDiscussionProvider(
      (async () => jsonResponse({ id: 100, type: "story" })) as typeof fetch,
      apiBase,
    );

    await expect(provider.fetchTopComments(100)).resolves.toEqual([]);
  });
});
