import type { FeedItem } from "../feed/refresh";
import {
  getBrowserStorage,
  notifyStorageChange,
  storageWriteFailure,
  type StorageLike,
  type StorageWriteFailure,
  type StorageWriteResult,
} from "./storage";
import { isFeedItem } from "./feed-storage";

export const FAVORITES_STORAGE_KEY = "preddit:favorites:v1";

export interface SavedPost {
  item: FeedItem;
  savedAt: string;
}

export type ToggleFavoriteResult =
  | { ok: true; saved: boolean }
  | StorageWriteFailure;

const isSavedPost = (value: unknown): value is SavedPost => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as { item?: unknown; savedAt?: unknown };
  return typeof candidate.savedAt === "string" && isFeedItem(candidate.item);
};

const parseFavorites = (serialized: string | null): SavedPost[] => {
  if (serialized === null) return [];

  try {
    const parsed: unknown = JSON.parse(serialized);
    if (!Array.isArray(parsed) || !parsed.every(isSavedPost)) return [];
    return parsed;
  } catch {
    return [];
  }
};

let cachedFavoritesSnapshot: string | null | undefined;
let cachedFavoritesValue: SavedPost[] = [];

export const parseFavoritesSnapshot = (snapshot: string | null): SavedPost[] => {
  if (snapshot === cachedFavoritesSnapshot) return cachedFavoritesValue;
  cachedFavoritesSnapshot = snapshot;
  cachedFavoritesValue = parseFavorites(snapshot);
  return cachedFavoritesValue;
};

const readStoredFavorites = (
  storage: StorageLike,
): { ok: true; favorites: SavedPost[] } | StorageWriteFailure => {
  try {
    return { ok: true, favorites: parseFavorites(storage.getItem(FAVORITES_STORAGE_KEY)) };
  } catch (error) {
    return storageWriteFailure(error);
  }
};

export const readFavorites = (storage: StorageLike): SavedPost[] => {
  const result = readStoredFavorites(storage);
  return result.ok ? result.favorites : [];
};

export const saveFavorite = (
  storage: StorageLike,
  item: FeedItem,
  savedAt = new Date().toISOString(),
): StorageWriteResult => {
  const current = readStoredFavorites(storage);
  if (!current.ok) return current;

  const next = [
    { item, savedAt },
    ...current.favorites.filter((favorite) => favorite.item.id !== item.id),
  ];
  return writeFavorites(storage, next);
};

export const toggleFavorite = (
  storage: StorageLike,
  item: FeedItem,
  savedAt = new Date().toISOString(),
): ToggleFavoriteResult => {
  const current = readStoredFavorites(storage);
  if (!current.ok) return current;

  const exists = current.favorites.some((favorite) => favorite.item.id === item.id);
  const next = exists
    ? current.favorites.filter((favorite) => favorite.item.id !== item.id)
    : [{ item, savedAt }, ...current.favorites];
  const result = writeFavorites(storage, next);
  return result.ok ? { ok: true, saved: !exists } : result;
};

export const removeFavorite = (
  storage: StorageLike,
  redditId: string,
): StorageWriteResult => {
  const current = readStoredFavorites(storage);
  if (!current.ok) return current;

  return writeFavorites(
    storage,
    current.favorites.filter((favorite) => favorite.item.id !== redditId),
  );
};

export const writeFavorites = (
  storage: StorageLike,
  favorites: SavedPost[],
): StorageWriteResult => {
  let serialized: string;
  try {
    serialized = JSON.stringify(favorites);
  } catch (error) {
    return storageWriteFailure(error);
  }

  try {
    storage.setItem(FAVORITES_STORAGE_KEY, serialized);
    return { ok: true };
  } catch (error) {
    return storageWriteFailure(error);
  }
};

export const readFavoritesFromBrowser = () => {
  const storage = getBrowserStorage();
  return storage ? readFavorites(storage) : [];
};

const writeToBrowser = <Result extends StorageWriteResult>(
  write: (storage: StorageLike) => Result,
): Result | StorageWriteFailure => {
  const storage = getBrowserStorage();
  if (!storage) return { ok: false, reason: "unavailable" };

  const result = write(storage);
  if (result.ok) notifyStorageChange(FAVORITES_STORAGE_KEY);
  return result;
};

export const saveFavoriteToBrowser = (item: FeedItem, savedAt?: string) =>
  writeToBrowser((storage) => saveFavorite(storage, item, savedAt));

export const toggleFavoriteInBrowser = (item: FeedItem, savedAt?: string) =>
  writeToBrowser((storage) => toggleFavorite(storage, item, savedAt));

export const removeFavoriteFromBrowser = (redditId: string) =>
  writeToBrowser((storage) => removeFavorite(storage, redditId));
