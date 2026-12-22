const HACKER_NEWS_API_BASE = "https://hacker-news.firebaseio.com/v0";
const HACKER_NEWS_DISCUSSION_HOST = "news.ycombinator.com";
const LOOKUP_TIMEOUT_MS = 5_000;

const asSafeHttpUrl = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim()) return "";

  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
};

export const isHackerNewsDiscussionUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return (
      parsed.hostname === HACKER_NEWS_DISCUSSION_HOST &&
      parsed.pathname === "/item"
    );
  } catch {
    return false;
  }
};

export const resolveHackerNewsOutboundUrl = async (
  postId: string,
  cachedUrl: string,
  fetcher: typeof fetch = fetch,
  apiBase = HACKER_NEWS_API_BASE,
): Promise<string> => {
  const match = /^hn_([1-9][0-9]*)$/.exec(postId);
  const safeCachedUrl = asSafeHttpUrl(cachedUrl);
  const discussionUrl = match
    ? `https://news.ycombinator.com/item?id=${match[1]}`
    : safeCachedUrl;
  if (safeCachedUrl && !isHackerNewsDiscussionUrl(safeCachedUrl)) {
    return safeCachedUrl;
  }
  if (!match) return safeCachedUrl;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  try {
    const response = await fetcher(`${apiBase}/item/${match[1]}.json`, {
      signal: controller.signal,
    });
    if (!response.ok) return discussionUrl;

    const item: unknown = await response.json();
    if (typeof item !== "object" || item === null) return discussionUrl;

    return asSafeHttpUrl((item as { url?: unknown }).url) || discussionUrl;
  } catch {
    return discussionUrl;
  } finally {
    clearTimeout(timer);
  }
};
