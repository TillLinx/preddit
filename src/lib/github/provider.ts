import type { RedditFeedResult, RedditPost, RedditProvider } from "../reddit/types";

const GITHUB_SEARCH_ENDPOINT = "https://api.github.com/search/repositories";
const REQUEST_TIMEOUT_MS = 10_000;
const SEARCH_QUERIES = [
  "topic:artificial-intelligence",
  "topic:llm",
  "topic:ai-agents",
] as const;
const PER_QUERY_LIMIT = 8;
const RESULT_LIMIT = 12;
const MIN_DESCRIPTION_CHARS = 20;

interface GitHubRepository {
  id?: unknown;
  full_name?: unknown;
  description?: unknown;
  html_url?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  owner?: { login?: unknown };
}

const asString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const asNumber = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

const asIsoDate = (value: unknown): string | null => {
  const timestamp = Date.parse(asString(value));
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
};

const safeUrl = (value: unknown): string => {
  const url = asString(value);
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "github.com"
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
};

const parseRepository = (value: GitHubRepository): RedditPost | null => {
  const id = asNumber(value.id);
  const title = asString(value.full_name);
  const description = asString(value.description);
  const permalink = safeUrl(value.html_url);
  const publishedAt = asIsoDate(value.created_at);
  const updatedAt = asIsoDate(value.updated_at) ?? publishedAt;
  if (!id || !title || !permalink || !publishedAt || !updatedAt) return null;
  if (description.length < MIN_DESCRIPTION_CHARS) return null;
  if (/awesome/i.test(title)) return null;

  return {
    id: `github_${id}`,
    subreddit: "AI projects",
    title,
    author: asString(value.owner?.login) || "GitHub",
    permalink,
    publishedAt,
    updatedAt,
    body: description.slice(0, 1_200),
    thumbnailUrl: null,
    source: "github",
    sourceScore: asNumber(value.stargazers_count),
    commentCount: asNumber(value.forks_count),
  };
};

export class GitHubError extends Error {
  override readonly name = "GitHubError";

  constructor(readonly status: number) {
    super(`GitHub request failed with ${status}`);
  }
}

export class GitHubProvider implements RedditProvider {
  constructor(
    private readonly token: string | undefined,
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async fetchPosts(): Promise<RedditFeedResult> {
    const since = new Date(this.now().getTime() - 14 * 24 * 60 * 60 * 1_000)
      .toISOString()
      .slice(0, 10);
    const settled = await Promise.allSettled(
      SEARCH_QUERIES.map((topic) =>
        this.fetchQuery(`${topic} created:>=${since}`),
      ),
    );
    if (settled.every((result) => result.status === "rejected")) {
      const failure = settled.find(
        (result): result is PromiseRejectedResult => result.status === "rejected",
      );
      throw failure?.reason instanceof GitHubError
        ? failure.reason
        : new GitHubError(502);
    }

    const byId = new Map<number, GitHubRepository>();
    for (const result of settled) {
      if (result.status !== "fulfilled") continue;
      for (const item of result.value) {
        const id = asNumber(item.id);
        if (id && !byId.has(id)) byId.set(id, item);
      }
    }

    return {
      fetchedAt: new Date().toISOString(),
      source: "github",
      posts: Array.from(byId.values())
        .map((item) => parseRepository(item))
        .filter((item): item is RedditPost => item !== null)
        .sort((left, right) => (right.sourceScore ?? 0) - (left.sourceScore ?? 0))
        .slice(0, RESULT_LIMIT),
    };
  }

  private async fetchQuery(q: string): Promise<GitHubRepository[]> {
    const query = new URLSearchParams({
      q,
      sort: "stars",
      order: "desc",
      per_page: String(PER_QUERY_LIMIT),
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetcher(`${GITHUB_SEARCH_ENDPOINT}?${query}`, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new GitHubError(response.status);
      const payload = (await response.json()) as { items?: unknown };
      if (!Array.isArray(payload.items)) throw new GitHubError(502);
      return payload.items as GitHubRepository[];
    } catch (error) {
      if (error instanceof GitHubError) throw error;
      throw new GitHubError(controller.signal.aborted ? 504 : 502);
    } finally {
      clearTimeout(timeout);
    }
  }
}
