export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type StorageWriteResult =
  | { ok: true }
  | { ok: false; reason: "unavailable" | "quota" };

export type StorageWriteFailure = Extract<
  StorageWriteResult,
  { ok: false }
>;

export const STORAGE_CHANGE_EVENT = "preddit:storage-change";

const isQuotaError = (error: unknown) => {
  if (typeof error !== "object" || error === null) return false;

  const candidate = error as { code?: unknown; message?: unknown; name?: unknown };
  const name = typeof candidate.name === "string" ? candidate.name : "";
  const message =
    typeof candidate.message === "string" ? candidate.message : "";

  return (
    candidate.code === 22 ||
    candidate.code === 1014 ||
    /quota(?:exceeded)?/i.test(name) ||
    /quota(?:\s+has)?\s+been exceeded|storage.*full/i.test(message)
  );
};

export const storageWriteFailure = (error: unknown): StorageWriteFailure => ({
  ok: false,
  reason: isQuotaError(error) ? "quota" : "unavailable",
});

export const getBrowserStorage = (): StorageLike | null => {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export const notifyStorageChange = (key: string) => {
  if (typeof window === "undefined") return;

  try {
    const event =
      typeof CustomEvent === "function"
        ? new CustomEvent(STORAGE_CHANGE_EVENT, { detail: { key } })
        : new Event(STORAGE_CHANGE_EVENT);
    window.dispatchEvent(event);
  } catch {
    // Storage writes should not fail because a notification cannot be delivered.
  }
};
