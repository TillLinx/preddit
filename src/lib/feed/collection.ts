import { dedupePosts } from "../posts/dedupe";
import {
  coreOperatorSignalSum,
  hasGenericSignal,
  signalScores,
  signalText,
  stripUrls,
  totalSignalScore,
} from "../posts/scoring";
import type {
  FeedSource,
  RedditPost,
  RedditPostSource,
  RedditProvider,
} from "../reddit/types";

export const FEED_RESULT_LIMIT = 20;
export const NEW_DISCOVERY_TARGET = 12;
export const MINIMUM_SELECTION_QUALITY = 22;
export const MINIMUM_SOURCE_REPRESENTATIVE_QUALITY = 25;

const sourceQuotas: Partial<Record<RedditPostSource, number>> = {
  hackernews: 12,
  producthunt: 6,
  techcrunch: 4,
  github: 3,
};

const sourceTrust: Record<RedditPostSource, number> = {
  hackernews: 2,
  producthunt: 2,
  techcrunch: 3,
  github: 1,
  rss: 1,
  api: 1,
};

export interface SourceProviderConfig {
  source: RedditPostSource;
  provider: RedditProvider;
}

export interface SourceCollectionStatus {
  source: RedditPostSource;
  received: number;
  selected: number;
  available: boolean;
}

export interface CollectedFeed {
  fetchedAt: string;
  source: FeedSource;
  posts: RedditPost[];
  candidateCount: number;
  sourceStatus: SourceCollectionStatus[];
}

interface RankedPost {
  post: RedditPost;
  sourceRank: number;
  quality: number;
  isNew: boolean;
  isDecisionRelevant: boolean;
}

const postText = (post: RedditPost): string => signalText(post);

const sourceRelevance = (post: RedditPost): number =>
  totalSignalScore(stripUrls(post.title)) * 2 +
  totalSignalScore(stripUrls(post.body));

export const isDecisionRelevant = (post: RedditPost): boolean => {
  const text = postText(post);
  // GitHub results are already topic-filtered and description-checked upstream.
  if (post.source === "github") return post.body.trim().length > 0;
  if (coreOperatorSignalSum(text) > 0) return true;
  // Generic Ask HN questions without a commercial signal are not operator news.
  if (/^ask hn\b/i.test(post.title)) return false;

  // AI-only items need a concrete description and a product cue; bare AI
  // mentions, URL path words, and generic questions do not qualify.
  return (
    signalScores(text).ai > 0 &&
    post.body.length >= 80 &&
    hasGenericSignal(text)
  );
};

const freshnessScore = (publishedAt: string, now: Date): number => {
  const timestamp = Date.parse(publishedAt);
  if (Number.isNaN(timestamp)) return 0;
  const hours = Math.max(0, (now.getTime() - timestamp) / 3_600_000);
  if (hours <= 24) return 14;
  if (hours <= 72) return 11;
  if (hours <= 7 * 24) return 7;
  if (hours <= 30 * 24) return 3;
  return 0;
};

const engagementScore = (post: RedditPost): number =>
  Math.min(12, Math.log2((post.sourceScore ?? 0) + 1) * 2) +
  Math.min(6, Math.log2((post.commentCount ?? 0) + 1) * 1.25);

const evidenceScore = (post: RedditPost): number => {
  const body = post.body.trim();
  let score = body.length >= 180 ? 8 : body.length >= 60 ? 4 : 0;
  if (/\$\s?\d|\b\d+(?:\.\d+)?(?:%|x|k|m|b)\b/i.test(body)) score += 3;
  if (/\b(announced|announcing|reported|according to|launched|released|raised)\b/i.test(body)) {
    score += 2;
  }
  return Math.min(12, score);
};

export const collectionQuality = (
  post: RedditPost,
  sourceRank: number,
  now = new Date(),
): number => {
  const sourceCount = new Set([post.source, ...(post.sourceReferences ?? [])]).size;
  const corroboration = Math.min(6, Math.max(0, sourceCount - 1) * 3);
  const sourceRankScore = Math.max(0, 6 - sourceRank / 2);

  return (
    sourceRelevance(post) +
    engagementScore(post) +
    freshnessScore(post.publishedAt, now) +
    evidenceScore(post) +
    sourceRankScore +
    sourceTrust[post.source] +
    corroboration
  );
};

const compareRankedPosts = (left: RankedPost, right: RankedPost): number => {
  const quality = right.quality - left.quality;
  if (quality !== 0) return quality;
  const freshness = right.post.publishedAt.localeCompare(left.post.publishedAt);
  if (freshness !== 0) return freshness;
  return left.post.id.localeCompare(right.post.id);
};

const combinedSource = (posts: RedditPost[]): FeedSource => {
  const sources = new Set(posts.map((post) => post.source));
  if (sources.size === 1) return posts[0]?.source ?? "hackernews";
  return "mixed";
};

export class SourceCollectionError extends Error {
  override readonly name = "SourceCollectionError";

  constructor(readonly status = 502) {
    super("All configured content sources were unavailable");
  }
}

export const collectPosts = async (
  providers: SourceProviderConfig[],
  seenIds: Iterable<string> = [],
  now = new Date(),
): Promise<CollectedFeed> => {
  const seen = new Set(seenIds);
  const results = await Promise.allSettled(
    providers.map(async (config) => ({
      source: config.source,
      result: await config.provider.fetchPosts(),
    })),
  );
  const successful = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (successful.length === 0) throw new SourceCollectionError();

  const sourceRanks = new Map<string, number>();
  for (const { result } of successful) {
    result.posts.forEach((post, rank) => {
      const current = sourceRanks.get(post.id);
      if (current === undefined || rank < current) sourceRanks.set(post.id, rank);
    });
  }
  const candidates = dedupePosts(successful.flatMap(({ result }) => result.posts));
  const ranked = candidates
    .map((post) => {
      const sourceRank = sourceRanks.get(post.id) ?? candidates.length;
      return {
        post,
        sourceRank,
        quality: collectionQuality(post, sourceRank, now),
        isNew: !seen.has(post.id),
        isDecisionRelevant: isDecisionRelevant(post),
      };
    })
    .sort(compareRankedPosts);
  const viable = ranked.filter(
    (candidate) =>
      candidate.isDecisionRelevant &&
      candidate.quality >= MINIMUM_SELECTION_QUALITY,
  );

  const selected: RankedPost[] = [];
  const selectedIds = new Set<string>();
  const counts = new Map<RedditPostSource, number>();
  const select = (candidate: RankedPost, allowQuotaOverflow = false): boolean => {
    if (selected.length >= FEED_RESULT_LIMIT || selectedIds.has(candidate.post.id)) return false;
    const quota = sourceQuotas[candidate.post.source] ?? FEED_RESULT_LIMIT;
    const count = counts.get(candidate.post.source) ?? 0;
    if (!allowQuotaOverflow && count >= quota) return false;
    selected.push(candidate);
    selectedIds.add(candidate.post.id);
    counts.set(candidate.post.source, count + 1);
    return true;
  };

  // Give each healthy source one defensible position before breadth is optimized.
  for (const provider of providers) {
    const representative = viable.find(
      (candidate) =>
        candidate.post.source === provider.source &&
        candidate.quality >= MINIMUM_SOURCE_REPRESENTATIVE_QUALITY &&
        (candidate.isNew || candidate.post.body.length > 0),
    );
    if (representative) select(representative);
  }

  for (const candidate of viable) {
    if (selected.filter((item) => item.isNew).length >= NEW_DISCOVERY_TARGET) break;
    if (candidate.isNew) select(candidate);
  }
  for (const candidate of viable) select(candidate);
  for (const candidate of viable) select(candidate, true);

  const posts = selected
    .sort(compareRankedPosts)
    .map(({ post, isNew }) => ({ ...post, isNew }));
  const sourceStatus = providers.map((provider) => {
    const result = successful.find((entry) => entry.source === provider.source)?.result;
    return {
      source: provider.source,
      received: result?.posts.length ?? 0,
      selected: posts.filter((post) => post.source === provider.source).length,
      available: result !== undefined,
    };
  });

  return {
    fetchedAt: successful
      .map(({ result }) => result.fetchedAt)
      .filter(Boolean)
      .sort()
      .at(-1) ?? new Date().toISOString(),
    source: combinedSource(posts),
    posts,
    candidateCount: candidates.length,
    sourceStatus,
  };
};
