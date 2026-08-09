import { convert } from "html-to-text";

const HACKER_NEWS_API_BASE = "https://hacker-news.firebaseio.com/v0";
const DISCUSSION_TIMEOUT_MS = 8_000;
const COMMENT_CANDIDATE_LIMIT = 8;
const COMMENT_RESULT_LIMIT = 3;
const COMMENT_TEXT_LIMIT = 1_000;

interface HackerNewsItem {
  id?: unknown;
  by?: unknown;
  type?: unknown;
  text?: unknown;
  kids?: unknown;
  deleted?: unknown;
  dead?: unknown;
}

export interface HackerNewsComment {
  id: number;
  author: string;
  text: string;
}

const cleanHtml = (html: string): string =>
  convert(html, {
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
    ],
    wordwrap: false,
  })
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, COMMENT_TEXT_LIMIT);

const asItem = (value: unknown): HackerNewsItem | null =>
  typeof value === "object" && value !== null
    ? (value as HackerNewsItem)
    : null;

export class HackerNewsDiscussionProvider {
  constructor(
    private readonly fetcher: typeof fetch = fetch,
    private readonly apiBase = HACKER_NEWS_API_BASE,
  ) {}

  async fetchTopComments(storyId: number): Promise<HackerNewsComment[]> {
    if (!Number.isInteger(storyId) || storyId <= 0) return [];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DISCUSSION_TIMEOUT_MS);

    try {
      const story = asItem(await this.fetchItem(storyId, controller.signal));
      const kids = Array.isArray(story?.kids)
        ? story.kids.filter(
            (id): id is number => Number.isInteger(id) && Number(id) > 0,
          )
        : [];
      const candidates = kids.slice(0, COMMENT_CANDIDATE_LIMIT);
      const items = await Promise.all(
        candidates.map((id) => this.fetchItem(id, controller.signal)),
      );

      return items
        .map(asItem)
        .filter((item): item is HackerNewsItem => item !== null)
        .map((item) => {
          const id = typeof item.id === "number" ? item.id : 0;
          const text = typeof item.text === "string" ? cleanHtml(item.text) : "";
          return {
            id,
            author: typeof item.by === "string" ? item.by.trim() : "unknown",
            text,
            valid:
              item.type === "comment" &&
              item.deleted !== true &&
              item.dead !== true &&
              id > 0 &&
              text.length > 0,
          };
        })
        .filter((comment) => comment.valid)
        .slice(0, COMMENT_RESULT_LIMIT)
        .map(({ id, author, text }) => ({ id, author, text }));
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchItem(id: number, signal: AbortSignal): Promise<unknown> {
    const response = await this.fetcher(`${this.apiBase}/item/${id}.json`, {
      headers: { "User-Agent": "preddit-hacker-news/0.1" },
      next: { revalidate: 300 },
      signal,
    });
    if (!response.ok) throw new Error(`Hacker News returned ${response.status}`);
    return response.json() as Promise<unknown>;
  }
}
