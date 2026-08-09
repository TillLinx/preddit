import { XMLParser } from "fast-xml-parser";
import { convert } from "html-to-text";

import type {
  RedditFeedResult,
  RedditPost,
  RedditProvider,
} from "./types";

const DEFAULT_SUBREDDITS = [
  "startups",
  "Entrepreneur",
  "smallbusiness",
  "SaaS",
  "SideProject",
  "EntrepreneurRideAlong",
  "ycombinator",
  "artificial",
  "LocalLLaMA",
  "AI_Agents",
  "ChatGPT",
  "OpenAI",
  "ClaudeAI",
];

const RSS_REQUEST_TIMEOUT_MS = 15_000;
const MAX_RSS_RESPONSE_BYTES = 1_024 * 1_024;

const parser = new XMLParser({
  attributeNamePrefix: "",
  ignoreAttributes: false,
  removeNSPrefix: true,
  textNodeName: "#text",
  trimValues: false,
});

type XmlRecord = Record<string, unknown>;

const asRecord = (value: unknown): XmlRecord =>
  typeof value === "object" && value !== null ? (value as XmlRecord) : {};

const asArray = <T>(value: T | T[] | undefined): T[] => {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
};

const asString = (value: unknown): string => {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return "";
};

const htmlToBody = (html: string): string =>
  convert(html, {
    baseElements: { selectors: [".md"], returnDomByDefault: true },
    selectors: [
      { selector: "table", format: "skip" },
      { selector: "a[href*='/comments/']", format: "skip" },
      { selector: "img", format: "skip" },
    ],
    wordwrap: false,
  }).trim();

const parseEntry = (value: unknown): RedditPost | null => {
  const entry = asRecord(value);
  const category = asRecord(entry.category);
  const author = asRecord(entry.author);
  const link = asRecord(asArray(entry.link)[0]);
  const thumbnail = asRecord(entry.thumbnail);
  const content = asRecord(entry.content);

  const id = asString(entry.id).trim();
  const title = asString(entry.title).trim();
  const permalink = asString(link.href).trim();

  if (!id || !title || !permalink) return null;

  return {
    id,
    subreddit: asString(category.term).trim(),
    title,
    author: asString(author.name).trim(),
    permalink,
    publishedAt: asString(entry.published).trim(),
    updatedAt: asString(entry.updated).trim(),
    body: htmlToBody(asString(content["#text"])),
    thumbnailUrl: asString(thumbnail.url).trim() || null,
    source: "rss",
  };
};

export const parseRedditFeed = (xml: string): RedditFeedResult => {
  const document = asRecord(parser.parse(xml));
  const feed = asRecord(document.feed);

  return {
    fetchedAt: asString(feed.updated).trim(),
    source: "rss",
    posts: asArray(feed.entry)
      .map(parseEntry)
      .filter((post): post is RedditPost => post !== null),
  };
};

export const buildRedditRssUrl = (
  subreddits = DEFAULT_SUBREDDITS,
  limit = 25,
): string => {
  const feed = subreddits.map(encodeURIComponent).join("+");
  return `https://www.reddit.com/r/${feed}/.rss?limit=${limit}`;
};

export class RedditRssError extends Error {
  override readonly name = "RedditRssError";

  constructor(readonly status: number) {
    super(`Reddit RSS request failed with ${status}`);
  }
}

class RedditRssTimeoutError extends Error {
  constructor() {
    super("Reddit RSS request timed out");
  }
}

export class RedditRssProvider implements RedditProvider {
  constructor(
    private readonly url = buildRedditRssUrl(),
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async fetchPosts(): Promise<RedditFeedResult> {
    const controller = new AbortController();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let rejectDeadline: (error: RedditRssTimeoutError) => void = () => undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      rejectDeadline = reject;
    });
    const timer = setTimeout(() => {
      const timeoutError = new RedditRssTimeoutError();
      controller.abort();
      if (reader) void reader.cancel().catch(() => undefined);
      rejectDeadline(timeoutError);
    }, RSS_REQUEST_TIMEOUT_MS);

    try {
      let response: Response;
      try {
        response = await Promise.race([
          this.fetcher(this.url, {
            headers: { "User-Agent": "preddit-rss/0.1" },
            next: { revalidate: 600 },
            signal: controller.signal,
          }),
          deadline,
        ]);
      } catch (error) {
        if (error instanceof RedditRssError) throw error;
        throw new RedditRssError(504);
      }

      if (!response.ok) throw new RedditRssError(response.status);

      try {
        const contentLength = Number(response.headers.get("content-length"));
        if (Number.isFinite(contentLength) && contentLength > MAX_RSS_RESPONSE_BYTES) {
          throw new RedditRssError(502);
        }

        if (!response.body) return parseRedditFeed("");

        reader = response.body.getReader();
        const decoder = new TextDecoder();
        let receivedBytes = 0;
        let body = "";

        while (true) {
          const chunk = await Promise.race([reader.read(), deadline]);
          if (chunk.done) break;

          receivedBytes += chunk.value.byteLength;
          if (receivedBytes > MAX_RSS_RESPONSE_BYTES) {
            void reader.cancel().catch(() => undefined);
            throw new RedditRssError(502);
          }
          body += decoder.decode(chunk.value, { stream: true });
        }
        body += decoder.decode();
        return parseRedditFeed(body);
      } catch (error) {
        if (error instanceof RedditRssError) throw error;
        throw new RedditRssError(504);
      }
    } finally {
      clearTimeout(timer);
      if (reader) {
        try {
          reader.releaseLock();
        } catch {
          // The deadline cancellation may still own a pending read.
        }
      }
    }
  }
}
