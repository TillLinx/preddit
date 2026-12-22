"use client";

import { Star, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, type MouseEvent, type RefObject } from "react";

import { trapFocus } from "@/lib/a11y/focus-trap";
import { sourceLabel } from "@/lib/posts/sources";
import type { FeedItem } from "@/lib/feed/refresh";
import type { SavedPost } from "@/lib/storage/favorites-storage";

const shouldOpenInApp = (event: MouseEvent<HTMLAnchorElement>) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

export function FavoritesSheet({
  favorites,
  open,
  onClose,
  onOpenPost,
  triggerRef,
}: {
  favorites: SavedPost[];
  open: boolean;
  onClose: () => void;
  onOpenPost?: (item: FeedItem) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const sheet = sheetRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => closeRef.current?.focus());

    const cleanupTrap = sheet ? trapFocus(sheet) : () => undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cleanupTrap();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      requestAnimationFrame(() => trigger?.focus());
    };
  }, [onClose, open, triggerRef]);

  return (
    <div
      className="sheet-layer"
      data-open={open ? "true" : "false"}
      aria-hidden={!open}
      inert={!open}
    >
      <button
        type="button"
        className="sheet-backdrop"
        aria-label="关闭收藏库"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
      />
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="favorites-title"
        className="favorites-sheet"
      >
        <div className="sheet-handle" aria-hidden="true" />
        <header className="sheet-header">
          <div>
            <h2 id="favorites-title">收藏库</h2>
            <p>数据保存于该设备 · {favorites.length} 篇</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-button"
            aria-label="关闭收藏库"
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </header>

        {favorites.length ? (
          <ol className="favorites-list">
            {favorites.map(({ item }) => (
              <li key={item.id}>
                <Link
                  href={`/post/${encodeURIComponent(item.id)}`}
                  prefetch={false}
                  onClick={(event) => {
                    if (!onOpenPost || !shouldOpenInApp(event)) {
                      onClose();
                      return;
                    }
                    event.preventDefault();
                    onOpenPost(item);
                  }}
                >
                  <span>{sourceLabel(item)}</span>
                  <strong>{item.translation?.titleZh ?? item.title}</strong>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <div className="favorites-empty">
            <Star size={28} strokeWidth={1.5} />
            <p>还没有收藏</p>
            <span>在帖子详情页点按星标即可保存</span>
          </div>
        )}
      </section>
    </div>
  );
}
