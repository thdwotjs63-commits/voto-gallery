import { NextRequest, NextResponse } from "next/server";
import { insertPhotoRequest } from "@/lib/photo-requests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

/** 공개: 사진 신청 접수 */
export async function POST(req: NextRequest) {
  // 신청 마감 스위치 (환경변수)
  const open =
    (process.env.NEXT_PUBLIC_REQUESTS_OPEN ?? "true").toLowerCase() !== "false";
  if (!open) {
    return json({ ok: false, error: "requests_closed" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "bad_json" }, 400);
  }

  const result = await insertPhotoRequest({
    team: String(body.team ?? ""),
    player: String(body.player ?? ""),
    isCustom: Boolean(body.isCustom),
    email: body.email ? String(body.email) : undefined,
    memo: body.memo ? String(body.memo) : undefined,
  });

  if (!result.ok) {
    const status = result.error === "invalid_email" ? 400 : 500;
    return json(result, status);
  }
  return json({ ok: true });
}
