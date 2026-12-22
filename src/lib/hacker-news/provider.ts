import { convert } from "html-to-text";

import { stripUrls, totalSignalScore } from "../posts/scoring";
import type {
  RedditFeedResult,
  RedditPost,
  RedditProvider,
} from "../reddit/types";

const HACKER_NEWS_API_BASE = "https://hacker-news.firebaseio.com/v0";
const HACKER_NEWS_TIMEOUT_MS = 12_000;
const MAX_HACKER_NEWS_RESPONSE_BYTES = 512 * 1024;
const STORIES_PER_FEED = 20;
const ITEM_REQUEST_CONCURRENCY = 12;
const RESULT_LIMIT = 30;
const RESERVED_STORIES_PER_LANE = 4;
const MAX_STORIES_PER_DOMAIN = 2;

const STORY_FEEDS = [
  { endpoint: "topstories", lane: "top" },
  { endpoint: "beststories", lane: "best" },
  { endpoint: "newstories", lane: "new" },
  { endpoint: "askstories", lane: "ask" },
  { endpoint: "showstories", lane: "show" },
] as const;

const RESERVED_LANES = ["ask", "show", "new"] as const;

type StoryFeed = (typeof STORY_FEEDS)[number];
type StoryLane = StoryFeed["lane"];
type StoryChannel = "Hacker News" | "Ask HN" | "Show HN";

interface HackerNewsItem {
  id?: unknown;
  by?: unknown;
  title?: unknown;
  text?: unknown;
  url?: unknown;
  time?: unknown;
  score?: unknown;
  descendants?: unknown;
  type?: unknown;
  deleted?: unknown;
  dead?: unknown;
}

interface StoryFeedResult {
  feed: StoryFeed;
  ids: number[];
}

interface StoryCandidate {
  id: number;
  laneRanks: Partial<Record<StoryLane, number>>;
}

interface LoadedStoryCandidate extends StoryCandidate {
  item: HackerNewsItem;
}

interface RankedStory {
  candidate: LoadedStoryCandidate;
  post: RedditPost;
  quality: number;
  externalDomain: string | null;
}

const asString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const asFiniteNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const asSafeHttpUrl = (value: unknown): string => {
  const url = asString(value);
  if (!url) return "";

  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
};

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
    .trim();

const stableChannel = (item: HackerNewsItem): StoryChannel => {
  const title = asString(item.title);
  if (/^ask hn\b/i.test(title)) {
    return "Ask HN";
  }
  if (/^show hn\b/i.test(title)) {
    return "Show HN";
  }
  return "Hacker News";
};

const relevanceScore = (post: RedditPost): number => {
  const text = `${stripUrls(post.title)}\n${stripUrls(post.body)}`;
  const score = totalSignalScore(text);
  if (post.subreddit === "Ask HN" && score > 0) return score + 1;
  return score;
};

const itemScore = (item: HackerNewsItem): number =>
  Math.max(0, asFiniteNumber(item.score) ?? 0);

const itemCommentCount = (item: HackerNewsItem): number =>
  Math.max(0, asFiniteNumber(item.descendants) ?? 0);

const itemTimestamp = (item: HackerNewsItem): number =>
  asFiniteNumber(item.time) ?? 0;

const externalDomain = (item: HackerNewsItem): string | null => {
  const url = asSafeHttpUrl(item.url);
  if (!url) return null;

  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return hostname === "news.ycombinator.com" ? null : hostname;
  } catch {
    return null;
  }
};

const storyQuality = (
  post: RedditPost,
  item: HackerNewsItem,
  candidate: StoryCandidate,
): number => {
  const relevance = relevanceScore(post);
  const engagement =
    Math.min(18, Math.log2(itemScore(item) + 1) * 2.5) +
    Math.min(10, Math.log2(itemCommentCount(item) + 1) * 1.5);
  const ageHours = Math.max(
    0,
    (Date.now() / 1_000 - itemTimestamp(item)) / 3_600,
  );
  const recency = Math.max(0, 14 - Math.log2(ageHours + 1) * 2.2);
  const sourceRanks = Object.values(candidate.laneRanks);
  const bestSourceRank = sourceRanks.length > 0 ? Math.min(...sourceRanks) : STORIES_PER_FEED;
  const listPosition = Math.max(0, 7 - bestSourceRank / 3);
  const sourceText = post.body.length >= 100 ? 5 : post.body.length > 0 ? 2 : 0;

  return relevance * 4 + engagement + recency + listPosition + sourceText;
};

const compareRankedStories = (left: RankedStory, right: RankedStory): number => {
  const quality = right.quality - left.quality;
  if (quality !== 0) return quality;

  const timestamp =
    itemTimestamp(right.candidate.item) - itemTimestamp(left.candidate.item);
  if (timestamp !== 0) return timestamp;

  return left.post.id.localeCompare(right.post.id);
};

export class HackerNewsError extends Error {
  override readonly name = "HackerNewsError";

  constructor(readonly status: number) {
    super(`Hacker News request failed with ${status}`);
  }
}

class HackerNewsTimeoutError extends Error {
  constructor() {
    super("Hacker News request timed out");
  }
}

export class HackerNewsProvider implements RedditProvider {
  constructor(
    private readonly fetcher: typeof fetch = fetch,
    private readonly apiBase = HACKER_NEWS_API_BASE,
  ) {}

  async fetchPosts(): Promise<RedditFeedResult> {
    const controller = new AbortController();
    let rejectDeadline: (reason: HackerNewsTimeoutError) => void = () => undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      rejectDeadline = reject;
    });
    const timer = setTimeout(() => {
      controller.abort();
      rejectDeadline(new HackerNewsTimeoutError());
    }, HACKER_NEWS_TIMEOUT_MS);

    try {
      const feedResults = await Promise.allSettled(
        STORY_FEEDS.map(async (feed) => ({
          feed,
          ids: await this.fetchStoryIds(feed.endpoint, controller.signal, deadline),
        })),
      );
      const successfulFeeds = feedResults.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      if (successfulFeeds.length === 0) {
        this.throwFeedFailure(feedResults);
      }

      const candidates = this.buildCandidates(successfulFeeds);
      const stories = await this.fetchCandidates(
        candidates,
        controller.signal,
        deadline,
      );
      const rankedStories = stories
        .map((candidate) => {
          const channel = stableChannel(candidate.item);
          const post = this.toPost(candidate.item, channel);
          if (!post) return null;
          return {
            candidate,
            post,
            quality: storyQuality(post, candidate.item, candidate),
            externalDomain: externalDomain(candidate.item),
          };
        })
        .filter((story): story is RankedStory => story !== null)
        .sort(compareRankedStories);
      const posts = this.selectStories(rankedStories);

      if (candidates.length > 0 && posts.length === 0) {
        throw new HackerNewsError(502);
      }

      return {
        fetchedAt: new Date().toISOString(),
        source: "hackernews",
        posts,
      };
    } catch (error) {
      if (error instanceof HackerNewsError) throw error;
      throw new HackerNewsError(error instanceof HackerNewsTimeoutError ? 504 : 502);
    } finally {
      clearTimeout(timer);
    }
  }

  private throwFeedFailure(
    results: PromiseSettledResult<StoryFeedResult>[],
  ): never {
    for (const result of results) {
      if (result.status !== "rejected") continue;
      if (
        result.reason instanceof HackerNewsError ||
        result.reason instanceof HackerNewsTimeoutError
      ) {
        throw result.reason;
      }
    }
    throw new HackerNewsError(502);
  }

  private buildCandidates(feedResults: StoryFeedResult[]): StoryCandidate[] {
    const candidates = new Map<number, StoryCandidate>();

    for (const { feed, ids } of feedResults) {
      ids.slice(0, STORIES_PER_FEED).forEach((id, rank) => {
        const candidate = candidates.get(id) ?? { id, laneRanks: {} };
        candidate.laneRanks[feed.lane] = rank;
        candidates.set(id, candidate);
      });
    }

    return Array.from(candidates.values());
  }

  private selectStories(stories: RankedStory[]): RedditPost[] {
    const selected: RankedStory[] = [];
    const selectedIds = new Set<string>();
    const domainCounts = new Map<string, number>();

    const select = (
      story: RankedStory,
      enforceDomainLimit = true,
    ): boolean => {
      if (selected.length >= RESULT_LIMIT || selectedIds.has(story.post.id)) {
        return false;
      }
      const currentDomainCount = story.externalDomain
        ? (domainCounts.get(story.externalDomain) ?? 0)
        : 0;
      if (enforceDomainLimit && currentDomainCount >= MAX_STORIES_PER_DOMAIN) {
        return false;
      }

      selected.push(story);
      selectedIds.add(story.post.id);
      if (story.externalDomain) {
        domainCounts.set(story.externalDomain, currentDomainCount + 1);
      }
      return true;
    };

    for (const lane of RESERVED_LANES) {
      let laneCount = 0;
      for (const story of stories) {
        if (laneCount >= RESERVED_STORIES_PER_LANE) break;
        if (story.candidate.laneRanks[lane] === undefined) continue;
        if (select(story)) laneCount += 1;
      }
    }

    for (const story of stories) select(story);
    for (const story of stories) select(story, false);

    return selected.sort(compareRankedStories).map(({ post }) => post);
  }

  private async fetchStoryIds(
    endpoint: StoryFeed["endpoint"],
    signal: AbortSignal,
    deadline: Promise<never>,
  ): Promise<number[]> {
    const value = await this.fetchJson(`${endpoint}.json`, signal, deadline);
    if (!Array.isArray(value) || !value.every((id) => typeof id === "number" && Number.isInteger(id))) {
      throw new HackerNewsError(502);
    }
    return value;
  }

  private async fetchCandidates(
    candidates: StoryCandidate[],
    signal: AbortSignal,
    deadline: Promise<never>,
  ): Promise<LoadedStoryCandidate[]> {
    const results: LoadedStoryCandidate[] = [];
    let nextIndex = 0;
    const workers = Array.from(
      { length: Math.min(ITEM_REQUEST_CONCURRENCY, candidates.length) },
      async () => {
        while (nextIndex < candidates.length) {
          const candidate = candidates[nextIndex++];
          try {
            const item = await this.fetchJson(
              `item/${candidate.id}.json`,
              signal,
              deadline,
            );
            if (typeof item === "object" && item !== null) {
              results.push({ ...candidate, item: item as HackerNewsItem });
            }
          } catch (error) {
            if (error instanceof HackerNewsTimeoutError || signal.aborted) {
              throw error instanceof HackerNewsTimeoutError
                ? error
                : new HackerNewsTimeoutError();
            }
            // One unavailable or malformed HN item should not discard the rest of the feed.
          }
        }
      },
    );
    const workerResults = await Promise.allSettled(workers);
    for (const result of workerResults) {
      if (
        result.status === "rejected" &&
        result.reason instanceof HackerNewsTimeoutError
      ) {
        throw result.reason;
      }
    }
    return results;
  }

  private async fetchJson(
    path: string,
    signal: AbortSignal,
    deadline: Promise<never>,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await Promise.race([
        this.fetcher(`${this.apiBase}/${path}`, {
          headers: { "User-Agent": "preddit-hacker-news/0.1" },
          next: { revalidate: 300 },
          signal,
        }),
        deadline,
      ]);
    } catch (error) {
      if (error instanceof HackerNewsTimeoutError) throw error;
      throw new HackerNewsError(504);
    }

    if (!response.ok) throw new HackerNewsError(response.status);

    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_HACKER_NEWS_RESPONSE_BYTES) {
      throw new HackerNewsError(502);
    }

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      if (!response.body) throw new HackerNewsError(502);
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let receivedBytes = 0;
      let text = "";

      while (true) {
        const chunk = await Promise.race([reader.read(), deadline]);
        if (chunk.done) break;
        receivedBytes += chunk.value.byteLength;
        if (receivedBytes > MAX_HACKER_NEWS_RESPONSE_BYTES) {
          void reader.cancel().catch(() => undefined);
          throw new HackerNewsError(502);
        }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
      return JSON.parse(text);
    } catch (error) {
      if (error instanceof HackerNewsError || error instanceof HackerNewsTimeoutError) throw error;
      throw new HackerNewsError(502);
    } finally {
      if (reader) {
        try {
          reader.releaseLock();
        } catch {
          // A timed out read may still own the stream lock.
        }
      }
    }
  }

  private toPost(item: HackerNewsItem, channel: StoryChannel): RedditPost | null {
    const id = asFiniteNumber(item.id);
    const title = asString(item.title);
    const publishedSeconds = asFiniteNumber(item.time);
    if (
      id === null ||
      !Number.isInteger(id) ||
      id < 0 ||
      !title ||
      publishedSeconds === null ||
      item.deleted === true ||
      item.dead === true
    ) {
      return null;
    }

    const publishedAt = new Date(publishedSeconds * 1_000).toISOString();
    const discussionUrl = `https://news.ycombinator.com/item?id=${id}`;
    return {
      id: `hn_${id}`,
      subreddit: channel,
      title,
      author: asString(item.by) || "unknown",
      permalink: asSafeHttpUrl(item.url) || discussionUrl,
      publishedAt,
      updatedAt: publishedAt,
      body: cleanHtml(asString(item.text)).slice(0, 1_200),
      thumbnailUrl: null,
      source: "hackernews",
      sourceScore: itemScore(item),
      commentCount: itemCommentCount(item),
    };
  }
}
