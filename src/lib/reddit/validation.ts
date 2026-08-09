import { contentSources, type RedditPost } from "./types";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasString = (value: UnknownRecord, key: string): boolean =>
  typeof value[key] === "string";

const hasBoundedString = (
  value: UnknownRecord,
  key: string,
  maximumLength: number,
): boolean => hasString(value, key) && (value[key] as string).length <= maximumLength;

export const isRedditPost = (value: unknown): value is RedditPost => {
  if (!isRecord(value)) return false;
  return (
    hasBoundedString(value, "id", 128) &&
    hasBoundedString(value, "subreddit", 100) &&
    hasBoundedString(value, "title", 500) &&
    hasBoundedString(value, "author", 200) &&
    hasBoundedString(value, "permalink", 2_048) &&
    hasBoundedString(value, "publishedAt", 64) &&
    hasBoundedString(value, "updatedAt", 64) &&
    hasBoundedString(value, "body", 1_200) &&
    (value.thumbnailUrl === null ||
      (typeof value.thumbnailUrl === "string" && value.thumbnailUrl.length <= 2_048)) &&
    typeof value.source === "string" &&
    contentSources.includes(value.source as (typeof contentSources)[number]) &&
    (value.sourceScore === undefined || typeof value.sourceScore === "number") &&
    (value.commentCount === undefined || typeof value.commentCount === "number") &&
    (value.sourceReferences === undefined ||
      (Array.isArray(value.sourceReferences) &&
        value.sourceReferences.length <= 8 &&
        value.sourceReferences.every(
          (source) =>
            typeof source === "string" &&
            contentSources.includes(
              source as (typeof contentSources)[number],
            ),
        ))) &&
    (value.isNew === undefined || typeof value.isNew === "boolean")
  );
};
