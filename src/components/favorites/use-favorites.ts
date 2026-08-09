"use client";

import { useMemo } from "react";

import { useLocalStorage } from "@/components/use-local-storage";
import { FAVORITES_STORAGE_KEY, readFavorites } from "@/lib/storage/favorites-storage";

export function useFavorites() {
  const snapshot = useLocalStorage(FAVORITES_STORAGE_KEY);
  return useMemo(() => {
    if (!snapshot) return [];
    return readFavorites({
      getItem: (key) => (key === FAVORITES_STORAGE_KEY ? snapshot : null),
      setItem: () => undefined,
    });
  }, [snapshot]);
}
