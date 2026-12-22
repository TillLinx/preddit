"use client";

import { useMemo } from "react";

import { useLocalStorage } from "@/components/use-local-storage";
import { FAVORITES_STORAGE_KEY, parseFavoritesSnapshot } from "@/lib/storage/favorites-storage";

export function useFavorites() {
  const snapshot = useLocalStorage(FAVORITES_STORAGE_KEY);
  return useMemo(() => parseFavoritesSnapshot(snapshot), [snapshot]);
}
