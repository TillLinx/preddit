import type { FeedKeyword } from "../translation/types";
import type { FeedItem } from "./refresh";

export interface KeywordHeatEntry {
  term: string;
  postIds: string[];
  count: number;
  strongCount: number;
  watchCount: number;
  ratio: number;
}

export const buildKeywordHeat = (
  keywords: FeedKeyword[] | null | undefined,
  items: FeedItem[],
): KeywordHeatEntry[] => {
  if (!keywords?.length || items.length === 0) return [];
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const entries = keywords.flatMap((keyword) => {
    const postIds = Array.from(new Set(keyword.postIds)).filter((id) =>
      itemsById.has(id),
    );
    if (postIds.length === 0) return [];
    let strongCount = 0;
    let watchCount = 0;
    for (const id of postIds) {
      const level = itemsById.get(id)?.translation?.signalLevel ?? "context";
      if (level === "strong") strongCount += 1;
      else if (level === "watch") watchCount += 1;
    }
    return [
      {
        term: keyword.term,
        postIds,
        count: postIds.length,
        strongCount,
        watchCount,
        ratio: 0,
      },
    ];
  });
  if (entries.length === 0) return [];
  const maxCount = Math.max(...entries.map((entry) => entry.count));
  return entries
    .map((entry) => ({ ...entry, ratio: entry.count / maxCount }))
    .sort(
      (left, right) =>
        right.count - left.count ||
        right.strongCount - left.strongCount ||
        (left.term < right.term ? -1 : left.term > right.term ? 1 : 0),
    );
};

export const signalBadge = (
  entry: KeywordHeatEntry,
): { kind: "strong" | "watch"; count: number } | null => {
  if (entry.strongCount > 0) return { kind: "strong", count: entry.strongCount };
  if (entry.watchCount > 0) return { kind: "watch", count: entry.watchCount };
  return null;
};
