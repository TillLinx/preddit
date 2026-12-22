import type { RedditPost, RedditPostSource } from "../reddit/types";

const sourceNames: Record<RedditPostSource, string> = {
  rss: "Reddit",
  api: "Reddit",
  hackernews: "Hacker News",
  techcrunch: "TechCrunch",
  github: "GitHub",
  producthunt: "Product Hunt",
};

export const sourceName = (source: RedditPostSource): string => sourceNames[source];

const tagNames: Partial<Record<RedditPostSource, string>> = {
  producthunt: "PH",
  github: "GH",
  techcrunch: "TC",
};

export const sourceLabel = (post: RedditPost): string => {
  if (post.source === "hackernews") return post.subreddit;
  if (post.source === "rss" || post.source === "api") {
    return `r/${post.subreddit}`;
  }
  const displayName = tagNames[post.source] ?? sourceName(post.source);
  return post.subreddit
    ? `${displayName} · ${post.subreddit}`
    : displayName;
};
