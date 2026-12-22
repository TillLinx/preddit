import { memo } from "react";
import Link from "next/link";
import type { MouseEvent } from "react";

import type { FeedItem } from "@/lib/feed/refresh";
import { sourceLabel } from "@/lib/posts/sources";
import { categoryLabels } from "@/lib/translation/types";

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未知" : dateFormatter.format(date);
};

const shouldOpenInApp = (event: MouseEvent<HTMLAnchorElement>) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

export const PostList = memo(function PostList({
  items,
  onOpenPost,
}: {
  items: FeedItem[];
  onOpenPost?: (item: FeedItem) => void;
}) {
  return (
    <ol className="post-list">
      {items.map((item) => (
        <li key={item.id}>
          <article className="post-row">
            <div className="post-meta">
              <div className="post-meta-tags">
                <span className="post-source">{sourceLabel(item)}</span>
                {item.translation ? (
                  <span className="post-category">
                    {categoryLabels[item.translation.category]}
                  </span>
                ) : null}
                {item.isNew ? <b className="new-discovery">新发现</b> : null}
              </div>
              <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
            </div>
            <h2>
              <Link
                href={`/post/${encodeURIComponent(item.id)}`}
                prefetch={false}
                onClick={(event) => {
                  if (!onOpenPost || !shouldOpenInApp(event)) return;
                  event.preventDefault();
                  onOpenPost(item);
                }}
              >
                {item.translation?.titleZh ?? item.title}
              </Link>
            </h2>
            <p className={item.translation?.summaryZh ? undefined : "is-raw"}>
              {item.translation?.summaryZh || item.body || item.title}
            </p>
          </article>
        </li>
      ))}
    </ol>
  );
});
