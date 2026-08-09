"use client";

import { useCallback, useSyncExternalStore } from "react";

import { STORAGE_CHANGE_EVENT } from "@/lib/storage/storage";

const subscribe = (onStoreChange: () => void) => {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(STORAGE_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(STORAGE_CHANGE_EVENT, onStoreChange);
  };
};

const getServerSnapshot = () => null;

/**
 * Reads a localStorage key reactively, re-rendering on cross-tab `storage`
 * events and same-tab `STORAGE_CHANGE_EVENT` dispatches.
 */
export function useLocalStorage(key: string): string | null {
  const getSnapshot = useCallback(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }, [key]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
