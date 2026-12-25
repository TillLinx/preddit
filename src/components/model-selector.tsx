"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import type { RefreshStage } from "@/components/feed/refresh-status";
import { MODEL_OPTIONS } from "@/lib/translation/models";

interface ModelSelectorProps {
  currentModel: string;
  onSelect: (model: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refreshStage: RefreshStage | null;
  flash: boolean;
  paused: boolean;
}

const modelIndex = (model: string): number => {
  const index = MODEL_OPTIONS.findIndex((option) => option === model);
  return index < 0 ? 0 : index;
};

export function ModelSelector({
  currentModel,
  onSelect,
  open,
  onOpenChange,
  refreshStage,
  flash,
  paused,
}: ModelSelectorProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const closeAndFocus = useCallback(() => {
    onOpenChange(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, [onOpenChange]);

  const openMenu = useCallback(() => {
    const index = modelIndex(currentModel);
    setActiveIndex(index);
    setHighlightIndex(index);
    onOpenChange(true);
  }, [currentModel, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (menuRef.current?.contains(target) ||
          triggerRef.current?.contains(target))
      ) {
        return;
      }
      onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      itemRefs.current[activeIndex]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, activeIndex]);

  const select = (model: string) => {
    onSelect(model);
    closeAndFocus();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && !open) {
      event.preventDefault();
      openMenu();
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeAndFocus();
      return;
    }
    if (event.key === "Tab") {
      onOpenChange(false);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const last = MODEL_OPTIONS.length - 1;
    let next = activeIndex;
    if (event.key === "ArrowDown") next = activeIndex >= last ? 0 : activeIndex + 1;
    else if (event.key === "ArrowUp") next = activeIndex <= 0 ? last : activeIndex - 1;
    else if (event.key === "Home") next = 0;
    else next = last;
    setActiveIndex(next);
    setHighlightIndex(next);
    itemRefs.current[next]?.focus();
  };

  const motion =
    refreshStage !== null ? "scanning" : open ? "menu" : flash ? "done" : "idle";

  return (
    <div
      className="model-selector"
      data-motion={motion}
      data-paused={paused ? "true" : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        className="model-selector-trigger"
        aria-label={`切换模型，当前 ${currentModel}`}
        title="切换模型"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? "model-menu" : undefined}
        onClick={() => (open ? closeAndFocus() : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <svg
          className="model-eye"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            className="model-eye-shell"
            x="3.25"
            y="5.25"
            width="17.5"
            height="13.5"
            rx="4.75"
          />
          <g className="model-eye-look">
            <g className="model-eye-blink">
              <circle className="model-eye-iris" cx="12" cy="12" r="4.25" />
              <circle className="model-eye-pupil" cx="12" cy="12" r="2" />
              <circle className="model-eye-glint" cx="13.2" cy="10.7" r="0.72" />
            </g>
          </g>
        </svg>
      </button>
      {open ? (
        <div
          ref={menuRef}
          id="model-menu"
          className="model-menu"
          role="menu"
          aria-labelledby="model-menu-title"
          onKeyDown={onMenuKeyDown}
        >
          <p className="model-menu-title" id="model-menu-title">
            模型
          </p>
          <div
            className="model-menu-list-wrap"
            onPointerLeave={() => setHighlightIndex(activeIndex)}
          >
            <span
              className="model-menu-highlight"
              aria-hidden="true"
              style={{ transform: `translateY(${highlightIndex * 44}px)` }}
            />
            <ul className="model-menu-list">
              {MODEL_OPTIONS.map((option, index) => {
                const selected = option === currentModel;
                return (
                  <li key={option} role="none">
                    <button
                      ref={(node) => {
                        itemRefs.current[index] = node;
                      }}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      tabIndex={index === activeIndex ? 0 : -1}
                      className="model-menu-item"
                      data-active={highlightIndex === index ? "true" : undefined}
                      style={{ animationDelay: `${40 + index * 25}ms` }}
                      onPointerEnter={() => setHighlightIndex(index)}
                      onFocus={() => setHighlightIndex(index)}
                      onClick={() => select(option)}
                    >
                      <span className="model-menu-id">{option}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="model-menu-hint">切换后下次刷新生效</p>
        </div>
      ) : null}
    </div>
  );
}
