import { buildKeywordHeat, signalBadge } from "@/lib/feed/keyword-heat";
import type { FeedItem } from "@/lib/feed/refresh";
import type { FeedKeyword } from "@/lib/translation/types";

const refreshedFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const formatRefreshedAt = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : refreshedFormatter.format(date);
};

const signalLabels = { strong: "强", watch: "观察" } as const;

export function KeywordHeat({
  keywords,
  items,
  refreshedAt,
}: {
  keywords?: FeedKeyword[] | null;
  items: FeedItem[];
  refreshedAt?: string;
}) {
  if (items.length === 0) return null;
  if (!Array.isArray(keywords)) return null;
  const entries = buildKeywordHeat(keywords, items);
  if (entries.length === 0) {
    return (
      <p className="keyword-heat-fallback">关键词暂不可用 · 本轮按分类浏览</p>
    );
  }
  const keyTerms = entries
    .slice(0, 2)
    .map((entry) => entry.term)
    .join(" / ");
  return (
    <section className="keyword-heat" aria-labelledby="keyword-heat-title">
      <h2 id="keyword-heat-title" className="keyword-heat-title">
        今日关键 · {keyTerms}
      </h2>
      <p className="keyword-heat-caption">
        <span>按覆盖篇数</span>
        <span>本轮 {items.length} 篇</span>
        {refreshedAt ? <span>更新 {formatRefreshedAt(refreshedAt)}</span> : null}
      </p>
      <ol className="keyword-heat-list">
        {entries.map((entry) => {
          const badge = signalBadge(entry);
          return (
            <li key={entry.term} className="keyword-row">
              <div className="keyword-row-head">
                <span className="keyword-term">{entry.term}</span>
                <span className="keyword-meta">
                  <span className="keyword-count">{entry.count} 篇</span>
                  {badge ? (
                    <span className="keyword-signal" data-signal={badge.kind}>
                      {badge.count} {signalLabels[badge.kind]}
                    </span>
                  ) : null}
                </span>
              </div>
              <span className="keyword-bar" aria-hidden="true">
                <span
                  className="keyword-bar-fill"
                  style={{ width: `${Math.round(entry.ratio * 100)}%` }}
                />
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
