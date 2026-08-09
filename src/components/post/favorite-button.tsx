"use client";

import { Star } from "lucide-react";
import { useState } from "react";

import { useFavorites } from "@/components/favorites/use-favorites";
import type { FeedItem } from "@/lib/feed/refresh";
import { toggleFavoriteInBrowser } from "@/lib/storage/favorites-storage";

export function FavoriteButton({ item }: { item: FeedItem }) {
  const favorites = useFavorites();
  const stored = favorites.some((favorite) => favorite.item.id === item.id);
  const [optimistic, setOptimistic] = useState<{
    value: boolean;
    basedOn: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const active = optimistic?.basedOn === stored ? optimistic.value : stored;

  const toggle = () => {
    const next = !active;
    setOptimistic({ value: next, basedOn: stored });
    setError("");
    const result = toggleFavoriteInBrowser(item);
    if (!result.ok) {
      setOptimistic(null);
      setError(
        result.reason === "quota" ? "设备存储空间不足" : "无法保存到此设备",
      );
    } else {
      setOptimistic({ value: result.saved, basedOn: stored });
    }
  };

  return (
    <div className="favorite-control">
      <button
        type="button"
        className="favorite-button"
        aria-label={active ? "取消收藏" : "收藏帖子"}
        aria-pressed={active}
        title={active ? "取消收藏" : "收藏帖子"}
        onClick={toggle}
      >
        <Star size={24} strokeWidth={1.8} fill={active ? "currentColor" : "none"} />
      </button>
      {error ? <span role="alert" className="favorite-error">{error}</span> : null}
    </div>
  );
}
