import { NextResponse } from "next/server";

import { matchesAccessCode } from "@/lib/auth/access-code";
import { resolveHackerNewsOutboundUrl } from "@/lib/hacker-news/links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  if (!/^hn_[1-9][0-9]*$/.test(id)) {
    return NextResponse.json({ url: null }, { status: 404 });
  }

  const url = await resolveHackerNewsOutboundUrl(id, "");
  return NextResponse.json({ url });
}
