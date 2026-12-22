import type { TranslationCategory } from "../translation/types";

export type FeedCategory = "all" | TranslationCategory;

const feedCategories = new Set<FeedCategory>([
  "all",
  "startup_idea",
  "pain_point",
  "ai_trend",
  "product_launch",
  "case_study",
  "discussion",
  "other",
]);

export const parseFeedCategory = (value: string | undefined): FeedCategory =>
  value && feedCategories.has(value as FeedCategory)
    ? (value as FeedCategory)
    : "all";

export const feedCategoryHref = (category: FeedCategory): string =>
  category === "all" ? "/" : `/?category=${encodeURIComponent(category)}`;

export const parseCategorySearch = (search: string): FeedCategory =>
  parseFeedCategory(new URLSearchParams(search).get("category") ?? undefined);
