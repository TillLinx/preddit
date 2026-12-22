import type { RedditPost } from "../reddit/types";
import type { FeedKeyword, PostTranslation } from "../translation/types";

export const TRANSLATION_PROMPT_VERSION = "2026-12-20-signal-v2";
export const KEYWORD_PROMPT_VERSION = "2026-12-23-keywords-v1";
export const DEFAULT_DASHSCOPE_MODEL = "deepseek-v4.1-flash-1214";

export interface TranslationCacheEntry {
  postId: string;
  fingerprint: string;
  cacheVersion: string;
  translation: PostTranslation;
  cachedAt: string;
  lastUsedAt: string;
}

export interface CachedKeywords {
  feedSignature: string;
  cacheVersion: string;
  keywords: FeedKeyword[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isFeedKeyword = (value: unknown): value is FeedKeyword =>
  isRecord(value) &&
  typeof value.term === "string" &&
  value.term.trim().length > 0 &&
  Array.isArray(value.postIds) &&
  value.postIds.every((id) => typeof id === "string" && id.length > 0);

export const isCachedKeywords = (value: unknown): value is CachedKeywords =>
  isRecord(value) &&
  typeof value.feedSignature === "string" &&
  typeof value.cacheVersion === "string" &&
  Array.isArray(value.keywords) &&
  value.keywords.every(isFeedKeyword);

const fnv1a = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
};

const postContent = (post: RedditPost): string =>
  JSON.stringify([
    post.source,
    post.id,
    post.subreddit,
    post.permalink,
    post.title,
    post.body,
  ]);

const collectionPost = (post: RedditPost) => ({
  id: post.id,
  subreddit: post.subreddit,
  title: post.title,
  author: post.author,
  permalink: post.permalink,
  publishedAt: post.publishedAt,
  updatedAt: post.updatedAt,
  body: post.body,
  thumbnailUrl: post.thumbnailUrl,
  source: post.source,
  sourceScore: post.sourceScore ?? null,
  commentCount: post.commentCount ?? null,
  sourceReferences: [...(post.sourceReferences ?? [])].sort(),
  isNew: post.isNew ?? false,
});

export const translationCacheVersion = (model?: string): string =>
  `${TRANSLATION_PROMPT_VERSION}:${model || DEFAULT_DASHSCOPE_MODEL}`;

export const keywordCacheVersion = (model?: string): string =>
  `${KEYWORD_PROMPT_VERSION}:${model || DEFAULT_DASHSCOPE_MODEL}`;

export const postFingerprint = (post: RedditPost): string =>
  `p_${fnv1a(postContent(post))}`;

export const feedFingerprint = (posts: RedditPost[]): string =>
  `f_${fnv1a(posts.map(postFingerprint).sort().join("\u001e"))}`;

// The cache key deliberately ignores ranking and engagement changes. The HMAC
// collection token uses this ordered snapshot to bind every client-returned field.
export const collectionSnapshot = (posts: RedditPost[]): string =>
  JSON.stringify(posts.map(collectionPost));

export const isReusableTranslation = (
  post: RedditPost,
  entry: TranslationCacheEntry,
  cacheVersion: string,
): boolean =>
  entry.cacheVersion === cacheVersion &&
  entry.postId === post.id &&
  entry.fingerprint === postFingerprint(post) &&
  entry.translation.redditId === post.id;

export const reusableTranslationsForPosts = (
  posts: RedditPost[],
  entries: TranslationCacheEntry[],
  cacheVersion: string,
): PostTranslation[] => {
  const entriesById = new Map(entries.map((entry) => [entry.postId, entry]));
  return posts.flatMap((post) => {
    const entry = entriesById.get(post.id);
    return entry && isReusableTranslation(post, entry, cacheVersion)
      ? [entry.translation]
      : [];
  });
};
