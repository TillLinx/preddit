"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import {
  buildChipThumbKeyframes,
  CHIP_THUMB_MOTION,
  prefersReducedMotion,
  type MotionBox,
} from "@/lib/motion";
import type { FeedItem } from "@/lib/feed/refresh";
import type { FeedCategory } from "@/lib/feed/navigation";
import { categoryLabels, translationCategories } from "@/lib/translation/types";

export type { FeedCategory } from "@/lib/feed/navigation";

const labels: Record<FeedCategory, string> = {
  all: "全部",
  ...categoryLabels,
};

const categoryOrder: FeedCategory[] = ["all", ...translationCategories];

type ThumbGeometry = {
  box: MotionBox | null;
  baseW: number;
  baseH: number;
  animation: Animation | null;
};

function readVisualBox(
  thumb: HTMLSpanElement,
  geometry: ThumbGeometry,
): MotionBox | null {
  if (typeof DOMMatrixReadOnly !== "function") return null;
  const computed = window.getComputedStyle(thumb).transform;
  if (!computed || computed === "none") return null;
  try {
    const matrix = new DOMMatrixReadOnly(computed);
    return {
      x: matrix.e,
      y: matrix.f + (geometry.baseH * (1 - matrix.d)) / 2,
      w: geometry.baseW * matrix.a,
      h: geometry.baseH * matrix.d,
    };
  } catch {
    return null;
  }
}

export function CategoryFilter({
  items,
  value,
  onChange,
}: {
  items: FeedItem[];
  value: FeedCategory;
  onChange: (category: FeedCategory) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const geometryRef = useRef<ThumbGeometry>({
    box: null,
    baseW: 0,
    baseH: 0,
    animation: null,
  });
  const lastValueRef = useRef<FeedCategory | null>(null);

  const counts = new Map<FeedCategory, number>([["all", items.length]]);
  for (const item of items) {
    if (!item.translation) continue;
    const category = item.translation.category;
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const categories = categoryOrder.filter(
    (category) => category === "all" || (counts.get(category) ?? 0) > 0,
  );
  const countsKey = categories
    .map((category) => `${category}:${counts.get(category) ?? 0}`)
    .join("|");

  const syncThumb = useCallback((animate: boolean) => {
    const container = containerRef.current;
    const thumb = thumbRef.current;
    if (!container || !thumb) return;
    const geometry = geometryRef.current;
    const active = container.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"]',
    );
    if (!active) {
      geometry.animation?.cancel();
      geometry.animation = null;
      geometry.box = null;
      delete thumb.dataset.ready;
      return;
    }
    const next: MotionBox = {
      x: active.offsetLeft,
      y: active.offsetTop,
      w: active.offsetWidth,
      h: active.offsetHeight,
    };
    const from = geometry.animation
      ? (readVisualBox(thumb, geometry) ?? geometry.box)
      : geometry.box;
    geometry.animation?.cancel();
    geometry.animation = null;
    geometry.box = next;
    geometry.baseW = next.w;
    geometry.baseH = next.h;
    thumb.style.width = `${next.w}px`;
    thumb.style.height = `${next.h}px`;
    thumb.style.transform = `translate(${next.x}px, ${next.y}px)`;
    thumb.dataset.ready = "true";
    if (!animate || !from || next.w <= 0 || next.h <= 0) return;
    if (prefersReducedMotion() || typeof thumb.animate !== "function") return;
    if (
      from.x === next.x &&
      from.y === next.y &&
      from.w === next.w &&
      from.h === next.h
    ) {
      return;
    }
    const animation = thumb.animate(buildChipThumbKeyframes(from, next), {
      duration: CHIP_THUMB_MOTION.durationMs,
    });
    geometry.animation = animation;
    animation.onfinish = () => {
      if (geometry.animation === animation) geometry.animation = null;
    };
  }, []);

  useLayoutEffect(() => {
    const previous = lastValueRef.current;
    lastValueRef.current = value;
    syncThumb(previous !== null && previous !== value);
  }, [value, countsKey, syncThumb]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const resync = () => syncThumb(false);
    window.addEventListener("resize", resync);
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(resync) : null;
    observer?.observe(container);
    return () => {
      window.removeEventListener("resize", resync);
      observer?.disconnect();
    };
  }, [syncThumb]);

  return (
    <div
      ref={containerRef}
      className="category-filter"
      role="group"
      aria-label="按类别筛选"
    >
      <span ref={thumbRef} className="category-thumb" aria-hidden="true" />
      {categories.map((category) => (
        <button
          key={category}
          type="button"
          className={value === category ? "is-active" : undefined}
          aria-pressed={value === category}
          onClick={() => onChange(category)}
        >
          <span>{labels[category]}</span>
          <span className="category-count">{counts.get(category) ?? 0}</span>
        </button>
      ))}
    </div>
  );
}
