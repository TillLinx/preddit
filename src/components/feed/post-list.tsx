import { memo } from "react";
import Link from "next/link";
import type { MouseEvent } from "react";

import type { FeedItem } from "@/lib/feed/refresh";
import { sourceLabel } from "@/lib/posts/sources";

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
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
            <span
              className="post-category-mark"
              data-category={item.translation?.category ?? "other"}
              aria-hidden="true"
            />
            <div className="post-meta">
              <span>{sourceLabel(item)}</span>
              {item.isNew ? <b className="new-discovery">新发现</b> : null}
              <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
            </div>
            <h2>
              <Link
                href={`/post/${encodeURIComponent(item.id)}`}
                onClick={(event) => {
                  if (!onOpenPost || !shouldOpenInApp(event)) return;
                  event.preventDefault();
                  onOpenPost(item);
                }}
              >
                {item.translation?.titleZh ?? item.title}
              </Link>
            </h2>
            <p>{item.translation?.summaryZh || item.body || item.title}</p>
          </article>
        </li>
      ))}
    </ol>
  );
});
