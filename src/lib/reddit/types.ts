export const contentSources = [
  "rss",
  "api",
  "hackernews",
  "techcrunch",
  "github",
  "producthunt",
] as const;

export type RedditPostSource = (typeof contentSources)[number];
export type FeedSource = RedditPostSource | "mixed";

export interface RedditPost {
  id: string;
  subreddit: string;
  title: string;
  author: string;
  permalink: string;
  publishedAt: string;
  updatedAt: string;
  body: string;
  thumbnailUrl: string | null;
  source: RedditPostSource;
  sourceScore?: number;
  commentCount?: number;
  sourceReferences?: RedditPostSource[];
  isNew?: boolean;
}

export interface RedditFeedResult {
  fetchedAt: string;
  source?: FeedSource;
  posts: RedditPost[];
}

export interface RedditProvider {
  fetchPosts(): Promise<RedditFeedResult>;
}
