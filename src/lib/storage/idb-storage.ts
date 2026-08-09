import type { FeedResponse } from "@/lib/feed/refresh";
import { isFeedResponse } from "./feed-storage";

const DB_NAME = "preddit";
const DB_VERSION = 1;
const FEED_STORE = "feed";

const openDB = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FEED_STORE)) {
        db.createObjectStore(FEED_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const runTransaction = <T>(
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> =>
  new Promise((resolve, reject) => {
    openDB()
      .then((db) => {
        const tx = db.transaction(FEED_STORE, mode);
        const store = tx.objectStore(FEED_STORE);
        const req = callback(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
      })
      .catch(reject);
  });

/** Read feed from IndexedDB. Returns null on any failure. */
export const readFeedFromIDB = async (): Promise<FeedResponse | null> => {
  try {
    const raw = await runTransaction<string | undefined>("readonly", (store) =>
      store.get("feed") as IDBRequest<string | undefined>,
    );
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isFeedResponse(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/** Write feed to IndexedDB. Returns true on success. */
export const writeFeedToIDB = async (feed: FeedResponse): Promise<boolean> => {
  try {
    await runTransaction("readwrite", (store) =>
      store.put(JSON.stringify(feed), "feed"),
    );
    return true;
  } catch {
    return false;
  }
};
