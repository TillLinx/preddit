import type { FeedItem } from "@/lib/feed/refresh";
import type { FeedCategory } from "@/lib/feed/navigation";
import { categoryLabels, translationCategories } from "@/lib/translation/types";

export type { FeedCategory } from "@/lib/feed/navigation";

const labels: Record<FeedCategory, string> = {
  all: "全部",
  ...categoryLabels,
};

const categoryOrder: FeedCategory[] = ["all", ...translationCategories];

export function CategoryFilter({
  items,
  value,
  onChange,
}: {
  items: FeedItem[];
  value: FeedCategory;
  onChange: (category: FeedCategory) => void;
}) {
  const counts = new Map<FeedCategory, number>([["all", items.length]]);
  for (const item of items) {
    if (!item.translation) continue;
    const category = item.translation.category;
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const categories = categoryOrder.filter(
    (category) => category === "all" || (counts.get(category) ?? 0) > 0,
  );

  return (
    <div className="category-filter" role="group" aria-label="按类别筛选">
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
