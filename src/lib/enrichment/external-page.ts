import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

import { convert } from "html-to-text";

import type { RedditPost } from "../reddit/types";
import { decodeHtmlEntities } from "../text/html-entities";

export const MIN_BODY_CHARS_FOR_ENRICHMENT = 160;
export const MAX_ENRICHED_BODY_CHARS = 800;
const REQUEST_TIMEOUT_MS = 5_000;
const TOTAL_BUDGET_MS = 8_000;
const MAX_RESPONSE_BYTES = 192 * 1_024;
const MAX_REDIRECTS = 3;
const MAX_DESCRIPTION_CHARS = 200;
const MAX_EXCERPT_CHARS = 400;
const CONCURRENCY = 4;
const CACHE_TTL_MS = 60 * 60 * 1_000;
const CACHE_LIMIT = 120;

const BLOCKED_HOSTNAMES = new Set([
  "news.ycombinator.com",
  "github.com",
  "www.github.com",
  "raw.githubusercontent.com",
  "twitter.com",
  "www.twitter.com",
  "x.com",
  "mobile.twitter.com",
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
  "t.co",
  "linkedin.com",
  "www.linkedin.com",
  "facebook.com",
  "www.facebook.com",
  "instagram.com",
  "www.instagram.com",
  "reddit.com",
  "www.reddit.com",
]);

const isPublicIpv4 = (address: string): boolean => {
  const parts = address.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [first, second] = parts;
  if (first === 100 && second >= 64 && second <= 127) return false;
  if (first === 172 && second >= 16 && second <= 31) return false;
  if (first === 192 && second === 168) return false;
  if (first === 198 && (second === 18 || second === 19)) return false;
  if (first === 192 && second === 0 && parts[2] === 2) return false;
  if (first === 198 && second === 51 && parts[2] === 100) return false;
  if (first === 203 && second === 0 && parts[2] === 113) return false;
  if (first === 0 || first === 10 || first === 127) return false;
  if (first === 169 && second === 254) return false;
  if (first >= 224) return false;
  return true;
};

export const isPublicIpAddress = (address: string): boolean => {
  const normalized = address.trim().toLowerCase();
  const family = isIP(normalized);
  if (family === 4) return isPublicIpv4(normalized);
  if (family === 6) {
    if (normalized === "::" || normalized === "::1") return false;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(normalized);
    if (mapped) return isPublicIpv4(mapped[1]);
    if (/^f[cd][0-9a-f]{2}:/.test(normalized)) return false;
    if (/^fe[89ab][0-9a-f]:/.test(normalized)) return false;
    if (/^ff[0-9a-f]{2}:/.test(normalized)) return false;
    return true;
  }
  return false;
};

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export const resolvePublicAddress = async (
  hostname: string,
): Promise<ResolvedAddress | null> => {
  const normalized = hostname.toLowerCase().replace(/\.$/, "");
  if (
    !normalized ||
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local")
  ) {
    return null;
  }
  const literal = isIP(normalized);
  if (literal === 4) {
    return isPublicIpv4(normalized) ? { address: normalized, family: 4 } : null;
  }
  if (literal === 6) {
    return isPublicIpAddress(normalized) ? { address: normalized, family: 6 } : null;
  }
  try {
    const addresses = await lookup(normalized, { all: true, verbatim: true });
    if (addresses.length === 0) return null;
    if (addresses.some((entry) => !isPublicIpAddress(entry.address))) return null;
    const first = addresses[0];
    return { address: first.address, family: first.family === 6 ? 6 : 4 };
  } catch {
    return null;
  }
};

export interface RawPageResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

export type PageRequest = (
  url: URL,
  address: string,
  family: 4 | 6,
  timeoutMs: number,
) => Promise<RawPageResponse>;

// The connection is pinned to the already-validated address through a custom
// lookup, so DNS rebinding cannot swap the target between validation and fetch.
export const defaultRequestPage: PageRequest = (url, address, family, timeoutMs) =>
  new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    let settled = false;
    const finish = (value: RawPageResponse) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const request = transport.request(
      url,
      {
        method: "GET",
        headers: {
          "User-Agent": "preddit-link-preview/1.0",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "Accept-Language": "en-US,en;q=0.8",
        },
        lookup: ((
          _hostname: string,
          options: unknown,
          callback: (...args: unknown[]) => void,
        ) => {
          // Node may request all addresses (autoSelectFamily); honor both shapes.
          const wantsAll =
            typeof options === "object" &&
            options !== null &&
            "all" in options &&
            (options as { all?: unknown }).all === true;
          if (wantsAll) callback(null, [{ address, family }]);
          else callback(null, address, family);
        }) as unknown as http.RequestOptions["lookup"],
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status < 200 || status >= 300) {
          response.resume();
          finish({ status, headers: response.headers, body: Buffer.alloc(0) });
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        response.on("data", (chunk: Buffer) => {
          received += chunk.byteLength;
          if (received > MAX_RESPONSE_BYTES) {
            response.destroy();
            request.destroy();
            fail(new Error("response too large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          finish({
            status,
            headers: response.headers,
            body: Buffer.concat(chunks),
          });
        });
        response.on("error", fail);
      },
    );
    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error("request timed out"));
    });
    request.on("error", fail);
    request.end();
  });

export interface PageMetadata {
  title: string;
  description: string;
  excerpt: string;
}

const META_TAG_PATTERN = /<meta\b[^>]*>/gi;
const ATTRIBUTE_PATTERN = (name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");

const readAttribute = (tag: string, name: string): string => {
  const match = ATTRIBUTE_PATTERN(name).exec(tag);
  if (!match) return "";
  return (match[1] ?? match[2] ?? match[3] ?? "").trim();
};

const collapseWhitespace = (value: string): string =>
  value.replace(/\s+/g, " ").trim();

export const extractPageMetadata = (html: string): PageMetadata | null => {
  const meta = new Map<string, string>();
  for (const tag of html.match(META_TAG_PATTERN) ?? []) {
    const content = readAttribute(tag, "content");
    if (!content) continue;
    const key = (readAttribute(tag, "property") || readAttribute(tag, "name")).toLowerCase();
    if (!key) continue;
    const decoded = collapseWhitespace(decodeHtmlEntities(content));
    if (decoded && !meta.has(key)) meta.set(key, decoded);
  }

  const pick = (...keys: string[]): string => {
    for (const key of keys) {
      const value = meta.get(key);
      if (value) return value;
    }
    return "";
  };

  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const title = collapseWhitespace(
    decodeHtmlEntities(pick("og:title", "twitter:title") || titleTag),
  ).slice(0, 200);
  const description = pick("og:description", "twitter:description", "description")
    .slice(0, MAX_DESCRIPTION_CHARS);

  const bodyHtml = html.replace(/<head\b[\s\S]*?<\/head>/i, " ");
  const mainHtml =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(bodyHtml)?.[1] ??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(bodyHtml)?.[1] ??
    bodyHtml;
  const text = collapseWhitespace(
    convert(mainHtml, {
      selectors: [
        { selector: "a", options: { ignoreHref: true } },
        { selector: "img", format: "skip" },
        { selector: "script", format: "skip" },
        { selector: "style", format: "skip" },
        { selector: "nav", format: "skip" },
        { selector: "header", format: "skip" },
        { selector: "footer", format: "skip" },
      ],
      wordwrap: false,
    }),
  );
  const excerpt = text.slice(0, MAX_EXCERPT_CHARS).trim();
  if (!description && !excerpt) return null;
  return { title, description, excerpt };
};

export const buildEnrichedBody = (metadata: PageMetadata): string =>
  collapseWhitespace([metadata.description, metadata.excerpt].filter(Boolean).join(" "))
    .slice(0, MAX_ENRICHED_BODY_CHARS);

export interface PageFetchDeps {
  resolve?: typeof resolvePublicAddress;
  request?: PageRequest;
  timeoutMs?: number;
}

export const fetchPageMetadata = async (
  rawUrl: string,
  options: PageFetchDeps = {},
): Promise<PageMetadata | null> => {
  const resolve = options.resolve ?? resolvePublicAddress;
  const request = options.request ?? defaultRequestPage;
  const deadline = Date.now() + (options.timeoutMs ?? REQUEST_TIMEOUT_MS * 2);
  let current: URL;
  try {
    current = new URL(rawUrl);
  } catch {
    return null;
  }

  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      if (current.protocol !== "http:" && current.protocol !== "https:") return null;
      if (BLOCKED_HOSTNAMES.has(current.hostname.toLowerCase())) return null;
      const remaining = deadline - Date.now();
      if (remaining <= 0) return null;
      const target = await resolve(current.hostname);
      if (!target) return null;
      const response = await request(
        current,
        target.address,
        target.family,
        Math.min(REQUEST_TIMEOUT_MS, remaining),
      );
      if (response.status >= 300 && response.status < 400) {
        const location = Array.isArray(response.headers.location)
          ? response.headers.location[0]
          : response.headers.location;
        if (!location) return null;
        try {
          current = new URL(location, current);
        } catch {
          return null;
        }
        continue;
      }
      if (response.status < 200 || response.status >= 300) return null;
      const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
      if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
        return null;
      }
      return extractPageMetadata(response.body.toString("utf8"));
    }
  } catch {
    return null;
  }
  return null;
};

const isBlockedHostname = (hostname: string): boolean => {
  const normalized = hostname.toLowerCase();
  return BLOCKED_HOSTNAMES.has(normalized) || BLOCKED_HOSTNAMES.has(normalized.replace(/^www\./, ""));
};

const shouldEnrich = (post: RedditPost): boolean => {
  if (post.body.trim().length >= MIN_BODY_CHARS_FOR_ENRICHMENT) return false;
  try {
    const url = new URL(post.permalink);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return !isBlockedHostname(url.hostname);
  } catch {
    return false;
  }
};

const bodyCache = new Map<string, { expiresAt: number; body: string | null }>();

export const enrichSelectedPosts = async (
  posts: RedditPost[],
  deps: PageFetchDeps = {},
): Promise<RedditPost[]> => {
  const targets = posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) => shouldEnrich(post));
  if (targets.length === 0) return posts;

  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const enrichedBodies = new Map<number, string>();
  let cursor = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      const { post, index } = targets[cursor];
      cursor += 1;
      const now = Date.now();
      if (now >= deadline) return;
      const cached = bodyCache.get(post.permalink);
      if (cached && cached.expiresAt > now) {
        if (cached.body) enrichedBodies.set(index, cached.body);
        continue;
      }
      const metadata = await fetchPageMetadata(post.permalink, {
        ...deps,
        timeoutMs: Math.min(REQUEST_TIMEOUT_MS, deadline - now),
      });
      const body = metadata ? buildEnrichedBody(metadata) : null;
      if (bodyCache.size >= CACHE_LIMIT) bodyCache.clear();
      bodyCache.set(post.permalink, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        body,
      });
      if (body) enrichedBodies.set(index, body);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()),
  );
  if (enrichedBodies.size === 0) return posts;
  return posts.map((post, index) => {
    const body = enrichedBodies.get(index);
    return body ? { ...post, body } : post;
  });
};
