import type { FeedItem } from "@/lib/feed/refresh";
import type { FeedCategory } from "@/lib/feed/navigation";
import type { TranslationCategory } from "@/lib/translation/types";

export type { FeedCategory } from "@/lib/feed/navigation";

const labels: Record<FeedCategory, string> = {
  all: "全部",
  startup_idea: "创业机会",
  pain_point: "用户痛点",
  ai_trend: "AI 趋势",
  product_launch: "产品发布",
  case_study: "案例",
  discussion: "讨论",
  other: "其他",
};

const headlineCategories = [
  "startup_idea",
  "pain_point",
  "ai_trend",
] as const satisfies readonly TranslationCategory[];

export function CategoryFilter({
  items,
  value,
  onChange,
}: {
  items: FeedItem[];
  value: FeedCategory;
  onChange: (category: FeedCategory) => void;
}) {
  const categories: FeedCategory[] = [
    "all",
    ...Array.from(
      new Set(
        items.flatMap((item) =>
          item.translation ? [item.translation.category] : [],
        ),
      ),
    ),
  ];
  const counts = items.reduce<Record<TranslationCategory, number>>(
    (result, item) => {
      if (item.translation) result[item.translation.category] += 1;
      return result;
    },
    {
      startup_idea: 0,
      pain_point: 0,
      ai_trend: 0,
      product_launch: 0,
      case_study: 0,
      discussion: 0,
      other: 0,
    },
  );

  return (
    <div className="signal-controls">
      <div className="signal-counts" aria-label="本轮信号统计">
        {headlineCategories.map((category) => (
          <button
            key={category}
            type="button"
            data-category={category}
            aria-pressed={value === category}
            onClick={() => onChange(value === category ? "all" : category)}
          >
            <strong>{counts[category]}</strong>
            <span>{labels[category]}</span>
          </button>
        ))}
      </div>
      <div className="category-filter" aria-label="按类别筛选">
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            className={value === category ? "is-active" : undefined}
            aria-pressed={value === category}
            onClick={() => onChange(category)}
          >
            {labels[category]}
          </button>
        ))}
      </div>
    </div>
  );
}
