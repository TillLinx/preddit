import { NextResponse } from "next/server";

import { matchesAccessCode } from "@/lib/auth/access-code";
import { HackerNewsDiscussionProvider } from "@/lib/hacker-news/discussion";
import { DashScopeTranslator } from "@/lib/translation/dashscope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const emptyResponse = () =>
  NextResponse.json({ summaryZh: null, commentCount: 0 });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const accessCode = process.env.PREDDIT_ACCESS_CODE;
  if (
    accessCode &&
    !matchesAccessCode(
      request.headers.get("X-Preddit-Access-Code") ?? "",
      accessCode,
    )
  ) {
    return NextResponse.json({ error: "访问码无效" }, { status: 401 });
  }
  if (process.env.NODE_ENV === "production" && !accessCode) {
    return NextResponse.json({ error: "服务尚未配置访问码" }, { status: 503 });
  }

  const { id } = await params;
  const match = /^hn_([1-9][0-9]*)$/.exec(id);
  if (!match || !process.env.DASHSCOPE_API_KEY) return emptyResponse();

  const comments = await new HackerNewsDiscussionProvider().fetchTopComments(
    Number(match[1]),
  );
  if (comments.length === 0) return emptyResponse();

  try {
    const summary = await new DashScopeTranslator({
      apiKey: process.env.DASHSCOPE_API_KEY,
      model: process.env.DASHSCOPE_MODEL,
    }).summarizeDiscussion(comments);
    return summary ? NextResponse.json(summary) : emptyResponse();
  } catch {
    return emptyResponse();
  }
}
