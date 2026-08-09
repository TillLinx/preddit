import type { RedditFeedResult, RedditPost, RedditProvider } from "../reddit/types";

const PRODUCT_HUNT_ENDPOINT = "https://api.producthunt.com/v2/api/graphql";
const REQUEST_TIMEOUT_MS = 12_000;
const RESULT_LIMIT = 12;

const query = `query PredditLatestProducts {
  posts(first: ${RESULT_LIMIT}) {
    edges {
      node {
        id
        name
        tagline
        description
        url
        createdAt
        votesCount
        commentsCount
      }
    }
  }
}`;

interface ProductHuntPost {
  id?: unknown;
  name?: unknown;
  tagline?: unknown;
  description?: unknown;
  url?: unknown;
  createdAt?: unknown;
  votesCount?: unknown;
  commentsCount?: unknown;
}

const asString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const asNumber = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

const safeUrl = (value: unknown): string => {
  const url = asString(value);
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
};

const parsePost = (value: ProductHuntPost): RedditPost | null => {
  const id = asString(value.id);
  const title = asString(value.name);
  const permalink = safeUrl(value.url);
  const timestamp = Date.parse(asString(value.createdAt));
  if (!id || !title || !permalink || Number.isNaN(timestamp)) return null;

  const publishedAt = new Date(timestamp).toISOString();
  const body = [asString(value.tagline), asString(value.description)]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 1_200);
  return {
    id: `producthunt_${id}`,
    subreddit: "Product launches",
    title,
    author: "Product Hunt",
    permalink,
    publishedAt,
    updatedAt: publishedAt,
    body,
    thumbnailUrl: null,
    source: "producthunt",
    sourceScore: asNumber(value.votesCount),
    commentCount: asNumber(value.commentsCount),
  };
};

export class ProductHuntError extends Error {
  override readonly name = "ProductHuntError";

  constructor(readonly status: number) {
    super(`Product Hunt request failed with ${status}`);
  }
}

export class ProductHuntProvider implements RedditProvider {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async fetchPosts(): Promise<RedditFeedResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetcher(PRODUCT_HUNT_ENDPOINT, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new ProductHuntError(response.status);

      const payload = (await response.json()) as {
        data?: { posts?: { edges?: Array<{ node?: ProductHuntPost }> } };
        errors?: unknown;
      };
      if (payload.errors || !Array.isArray(payload.data?.posts?.edges)) {
        throw new ProductHuntError(502);
      }

      return {
        fetchedAt: new Date().toISOString(),
        source: "producthunt",
        posts: payload.data.posts.edges
          .map((edge) => parsePost(edge.node ?? {}))
          .filter((post): post is RedditPost => post !== null),
      };
    } catch (error) {
      if (error instanceof ProductHuntError) throw error;
      throw new ProductHuntError(controller.signal.aborted ? 504 : 502);
    } finally {
      clearTimeout(timeout);
    }
  }
}
