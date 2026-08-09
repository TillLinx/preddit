import { FeedApp } from "@/components/feed-app";
import { parseFeedCategory } from "@/lib/feed/navigation";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const params = await searchParams;
  const category = Array.isArray(params.category)
    ? params.category[0]
    : params.category;

  return <FeedApp initialCategory={parseFeedCategory(category)} />;
}
