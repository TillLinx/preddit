"use client";

import { Star } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import { useFavorites } from "@/components/favorites/use-favorites";
import type { FeedItem } from "@/lib/feed/refresh";
import {
  buildStarPulseKeyframes,
  prefersReducedMotion,
  STAR_PULSE_MOTION,
} from "@/lib/motion";
import { toggleFavoriteInBrowser } from "@/lib/storage/favorites-storage";

export function FavoriteButton({ item }: { item: FeedItem }) {
  const favorites = useFavorites();
  const stored = favorites.some((favorite) => favorite.item.id === item.id);
  const [optimistic, setOptimistic] = useState<{
    value: boolean;
    basedOn: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const starRef = useRef<HTMLSpanElement>(null);
  const pulseRef = useRef<Animation | null>(null);
  const active = optimistic?.basedOn === stored ? optimistic.value : stored;

  const pulseStar = useCallback((saved: boolean) => {
    const star = starRef.current;
    if (!star || typeof star.animate !== "function" || prefersReducedMotion()) {
      return;
    }
    let fromScale = 1;
    if (pulseRef.current) {
      try {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(star).transform);
        if (Number.isFinite(matrix.a) && matrix.a > 0) fromScale = matrix.a;
      } catch {
        // Fall back to the rest scale when the current frame cannot be read.
      }
    }
    pulseRef.current?.cancel();
    pulseRef.current = star.animate(
      buildStarPulseKeyframes(
        saved ? STAR_PULSE_MOTION.saveDepth : STAR_PULSE_MOTION.unsaveDepth,
        fromScale,
      ),
      { duration: STAR_PULSE_MOTION.durationMs },
    );
  }, []);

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
      pulseStar(result.saved);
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
        <span ref={starRef} className="favorite-star">
          <Star size={24} strokeWidth={1.8} fill={active ? "currentColor" : "none"} />
        </span>
      </button>
      {error ? <span role="alert" className="favorite-error">{error}</span> : null}
    </div>
  );
}
