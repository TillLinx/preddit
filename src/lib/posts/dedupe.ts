import type { RedditPost } from "../reddit/types";

const TRACKING_KEYS = new Set(["fbclid", "gclid", "ref", "ref_src"]);

export const canonicalizeUrl = (value: string): string => {
  try {
    const url = new URL(value);
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.hash = "";

    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith("utm_") || TRACKING_KEYS.has(key)) {
        url.searchParams.delete(key);
      }
    }

    url.searchParams.sort();
    if (url.pathname !== "/") url.pathname = url.pathname.replace(/\/$/, "");

    return url.toString();
  } catch {
    return value.trim();
  }
};

export const dedupePosts = (posts: RedditPost[]): RedditPost[] => {
  const ids = new Map<string, RedditPost>();
  const urls = new Map<string, RedditPost>();
  const unique: RedditPost[] = [];

  for (const post of posts) {
    const url = canonicalizeUrl(post.permalink);
    const existing = ids.get(post.id) ?? urls.get(url);
    if (existing) {
      const sources = Array.from(
        new Set([
          existing.source,
          ...(existing.sourceReferences ?? []),
          post.source,
          ...(post.sourceReferences ?? []),
        ]),
      );
      if (sources.length > 1) existing.sourceReferences = sources;
      continue;
    }

    const sources = Array.from(
      new Set([post.source, ...(post.sourceReferences ?? [])]),
    );
    const normalized =
      sources.length > 1 ? { ...post, sourceReferences: sources } : { ...post };
    ids.set(normalized.id, normalized);
    urls.set(url, normalized);
    unique.push(normalized);
  }

  return unique;
};
