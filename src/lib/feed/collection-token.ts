import { createHmac, timingSafeEqual } from "node:crypto";

import { collectionSnapshot } from "./cache-protocol";
import type { RefreshCollection } from "./refresh-request";

const TOKEN_LIFETIME_MS = 5 * 60 * 1_000;

const signingSecret = (): string =>
  process.env.DASHSCOPE_API_KEY || process.env.PREDDIT_ACCESS_CODE || "";

const payload = (
  collection: Pick<
    RefreshCollection,
    "fetchedAt" | "posts" | "feedSignature" | "translationCacheVersion"
  >,
): string =>
  [
    collection.fetchedAt,
    collection.feedSignature,
    collection.translationCacheVersion,
    collectionSnapshot(collection.posts),
  ].join(".");

const signature = (value: string, secret: string): string =>
  createHmac("sha256", secret).update(value).digest("base64url");

export const createCollectionToken = (
  collection: Pick<
    RefreshCollection,
    "fetchedAt" | "posts" | "feedSignature" | "translationCacheVersion"
  >,
  now = Date.now(),
): string | null => {
  const secret = signingSecret();
  if (!secret) return null;
  const expiresAt = String(now + TOKEN_LIFETIME_MS);
  return `${expiresAt}.${signature(`${expiresAt}.${payload(collection)}`, secret)}`;
};

export const verifiesCollectionToken = (
  collection: Pick<
    RefreshCollection,
    | "fetchedAt"
    | "posts"
    | "feedSignature"
    | "translationCacheVersion"
    | "collectionToken"
  >,
  now = Date.now(),
): boolean => {
  const secret = signingSecret();
  if (!secret) return process.env.NODE_ENV !== "production";
  if (!collection.collectionToken) return false;
  const [expiresAt, actualSignature, ...rest] = collection.collectionToken.split(".");
  if (!expiresAt || !actualSignature || rest.length > 0) return false;
  const expiry = Number(expiresAt);
  if (!Number.isSafeInteger(expiry) || expiry < now || expiry > now + TOKEN_LIFETIME_MS) {
    return false;
  }
  const expected = signature(
    `${expiresAt}.${payload(collection)}`,
    secret,
  );
  const actual = Buffer.from(actualSignature);
  const expectedBuffer = Buffer.from(expected);
  return (
    actual.length === expectedBuffer.length &&
    timingSafeEqual(actual, expectedBuffer)
  );
};
