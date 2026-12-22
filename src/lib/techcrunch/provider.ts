import { convert } from "html-to-text";
import { XMLParser } from "fast-xml-parser";

import type { RedditFeedResult, RedditPost, RedditProvider } from "../reddit/types";
import { decodeHtmlEntities } from "../text/html-entities";

const FEEDS = [
  { channel: "Startups", url: "https://techcrunch.com/category/startups/feed/" },
  { channel: "AI", url: "https://techcrunch.com/category/artificial-intelligence/feed/" },
  { channel: "Venture", url: "https://techcrunch.com/category/venture/feed/" },
] as const;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 512 * 1024;
const ITEMS_PER_FEED = 8;
const RESULT_LIMIT = 18;

const parser = new XMLParser({
  attributeNamePrefix: "",
  ignoreAttributes: false,
  removeNSPrefix: true,
  textNodeName: "#text",
  trimValues: false,
});

type RecordValue = Record<string, unknown>;

const asRecord = (value: unknown): RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RecordValue)
    : {};

const asArray = <Value>(value: Value | Value[] | undefined): Value[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

const asString = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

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

const htmlToText = (value: string): string =>
  convert(value, {
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
      { selector: "script", format: "skip" },
    ],
    wordwrap: false,
  })
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 1_200);

const stableId = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `techcrunch_${(hash >>> 0).toString(36)}`;
};

const parseDate = (value: unknown): string | null => {
  const timestamp = Date.parse(asString(value));
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
};

const parseItem = (
  value: unknown,
  channel: string,
): RedditPost | null => {
  const item = asRecord(value);
  const title = decodeHtmlEntities(asString(item.title));
  const permalink = safeUrl(item.link);
  const publishedAt = parseDate(item.pubDate ?? item.date);
  if (!title || !permalink || !publishedAt) return null;

  const content = asString(item.encoded) || asString(item.description);
  return {
    id: stableId(permalink),
    subreddit: channel,
    title,
    author: asString(item.creator) || "TechCrunch",
    permalink,
    publishedAt,
    updatedAt: publishedAt,
    body: htmlToText(content),
    thumbnailUrl: null,
    source: "techcrunch",
  };
};

const parseFeed = (xml: string, channel: string): RedditPost[] => {
  const root = asRecord(parser.parse(xml));
  const rss = asRecord(root.rss);
  const feed = asRecord(rss.channel);
  return asArray(feed.item)
    .map((item) => parseItem(item, channel))
    .filter((item): item is RedditPost => item !== null)
    .slice(0, ITEMS_PER_FEED);
};

export class TechCrunchError extends Error {
  override readonly name = "TechCrunchError";

  constructor(readonly status: number) {
    super(`TechCrunch request failed with ${status}`);
  }
}

export class TechCrunchProvider implements RedditProvider {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  async fetchPosts(): Promise<RedditFeedResult> {
    const results = await Promise.allSettled(
      FEEDS.map(async (feed) => {
        const response = await this.fetchText(feed.url);
        return parseFeed(response, feed.channel);
      }),
    );
    const posts = results.flatMap((result) =>
      result.status === "fulfilled" ? result.value : [],
    );

    if (posts.length === 0 && results.every((result) => result.status === "rejected")) {
      const failure = results.find((result) => result.status === "rejected");
      throw failure?.status === "rejected" && failure.reason instanceof TechCrunchError
        ? failure.reason
        : new TechCrunchError(502);
    }

    return {
      fetchedAt: new Date().toISOString(),
      source: "techcrunch",
      posts: posts
        .sort((left, right) => right.publishedAt.localeCompare(left.publishedAt))
        .slice(0, RESULT_LIMIT),
    };
  }

  private async fetchText(url: string): Promise<string> {
    const controller = new AbortController();
    let rejectDeadline: (reason: TechCrunchError) => void = () => undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      rejectDeadline = reject;
    });
    const timeout = setTimeout(() => {
      controller.abort();
      rejectDeadline(new TechCrunchError(504));
    }, REQUEST_TIMEOUT_MS);
    try {
      const response = await Promise.race([
        this.fetcher(url, {
          headers: { "User-Agent": "preddit-techcrunch/0.1" },
          cache: "no-store",
          signal: controller.signal,
        }),
        deadline,
      ]);
      if (!response.ok) throw new TechCrunchError(response.status);

      const contentLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
        throw new TechCrunchError(502);
      }

      if (!response.body) throw new TechCrunchError(502);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let receivedBytes = 0;
      let body = "";
      try {
        while (true) {
          const chunk = await Promise.race([reader.read(), deadline]);
          if (chunk.done) break;
          receivedBytes += chunk.value.byteLength;
          if (receivedBytes > MAX_RESPONSE_BYTES) {
            void reader.cancel().catch(() => undefined);
            throw new TechCrunchError(502);
          }
          body += decoder.decode(chunk.value, { stream: true });
        }
        return body + decoder.decode();
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // A timed-out body read can still hold the stream lock.
        }
      }
    } catch (error) {
      if (error instanceof TechCrunchError) throw error;
      throw new TechCrunchError(controller.signal.aborted ? 504 : 502);
    } finally {
      clearTimeout(timeout);
    }
  }
}
