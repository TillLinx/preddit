import { afterEach, describe, expect, it, vi } from "vitest";

import type { FeedItem } from "../feed/refresh";
import {
  FAVORITES_STORAGE_KEY,
  readFavorites,
  removeFavorite,
  saveFavorite,
  saveFavoriteToBrowser,
  toggleFavorite,
} from "./favorites-storage";
import { STORAGE_CHANGE_EVENT, type StorageLike } from "./storage";

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>();
  getError: Error | null = null;
  setError: Error | null = null;

  getItem(key: string) {
    if (this.getError) throw this.getError;
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.setError) throw this.setError;
    this.values.set(key, value);
  }
}

const post = (id: string): FeedItem => ({
  id,
  subreddit: "startups",
  title: `Post ${id}`,
  author: "founder",
  permalink: `https://www.reddit.com/r/startups/comments/${id}`,
  publishedAt: "2026-07-19T09:00:00.000Z",
  updatedAt: "2026-07-19T09:01:00.000Z",
  body: "Body",
  thumbnailUrl: null,
  source: "rss",
  translation: null,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("favorites storage", () => {
  it("saves newest first and deduplicates by Reddit id", () => {
    const storage = new MemoryStorage();
    saveFavorite(storage, post("t3_first"), "2026-07-19T09:00:00.000Z");
    saveFavorite(storage, post("t3_second"), "2026-07-19T10:00:00.000Z");
    saveFavorite(storage, post("t3_first"), "2026-07-19T11:00:00.000Z");

    expect(readFavorites(storage)).toMatchObject([
      { item: { id: "t3_first" }, savedAt: "2026-07-19T11:00:00.000Z" },
      { item: { id: "t3_second" }, savedAt: "2026-07-19T10:00:00.000Z" },
    ]);
  });

  it("toggles and removes favorites by Reddit id", () => {
    const storage = new MemoryStorage();
    expect(
      toggleFavorite(storage, post("t3_first"), "2026-07-19T09:00:00.000Z"),
    ).toEqual({ ok: true, saved: true });
    expect(readFavorites(storage)).toHaveLength(1);

    expect(
      toggleFavorite(storage, post("t3_first"), "2026-07-19T10:00:00.000Z"),
    ).toEqual({ ok: true, saved: false });
    expect(readFavorites(storage)).toEqual([]);

    saveFavorite(storage, post("t3_first"));
    saveFavorite(storage, post("t3_second"));
    expect(removeFavorite(storage, "t3_first")).toEqual({ ok: true });
    expect(readFavorites(storage)).toMatchObject([{ item: { id: "t3_second" } }]);
  });

  it("recovers from malformed stored values", () => {
    const storage = new MemoryStorage();
    storage.values.set(FAVORITES_STORAGE_KEY, "not JSON");

    expect(readFavorites(storage)).toEqual([]);
    expect(saveFavorite(storage, post("t3_first"))).toEqual({ ok: true });
    expect(readFavorites(storage)).toHaveLength(1);
  });

  it("returns an empty list when reads are unavailable", () => {
    const storage = new MemoryStorage();
    storage.getError = new Error("Storage access denied");

    expect(readFavorites(storage)).toEqual([]);
    expect(saveFavorite(storage, post("t3_first"))).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("does not corrupt stored favorites when a write fails", () => {
    const storage = new MemoryStorage();
    saveFavorite(storage, post("t3_first"));
    const previous = storage.values.get(FAVORITES_STORAGE_KEY);
    storage.setError = Object.assign(new Error("quota exceeded"), {
      name: "QuotaExceededError",
    });

    expect(saveFavorite(storage, post("t3_second"))).toEqual({
      ok: false,
      reason: "quota",
    });
    expect(storage.values.get(FAVORITES_STORAGE_KEY)).toBe(previous);
  });

  it("emits one browser event after a successful write", () => {
    const storage = new MemoryStorage();
    const browser = new EventTarget() as EventTarget & { localStorage: StorageLike };
    browser.localStorage = storage;
    vi.stubGlobal("window", browser);
    const onChange = vi.fn();
    browser.addEventListener(STORAGE_CHANGE_EVENT, onChange);

    expect(saveFavoriteToBrowser(post("t3_first"), "2026-07-19T09:00:00.000Z")).toEqual({
      ok: true,
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
