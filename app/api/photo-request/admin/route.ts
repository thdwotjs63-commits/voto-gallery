import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  listPhotoRequests,
  setPhotoRequestStatus,
  tallyPhotoRequests,
  type PhotoRequestStatus,
} from "@/lib/photo-requests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_HEADER = "x-admin-password";
const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

function digest(v: string) {
  return createHash("sha256").update(v).digest();
}

function isValidAdmin(req: NextRequest): boolean {
  const expected = (process.env.ADMIN_PASSWORD ?? "").trim();
  if (!expected) return false;
  let provided = "";
  try {
    provided = decodeURIComponent(req.headers.get(ADMIN_HEADER) ?? "").trim();
  } catch {
    provided = "";
  }
  if (!provided) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

/** 관리: 집계 + 전체 목록 */
export async function GET(req: NextRequest) {
  if (!isValidAdmin(req)) return json({ error: "unauthorized" }, 401);
  try {
    const rows = await listPhotoRequests();
    const tally = tallyPhotoRequests(rows);
    return json({ ok: true, tally, rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
}

/** 관리: 신청 상태 변경 (new <-> done) */
export async function PATCH(req: NextRequest) {
  if (!isValidAdmin(req)) return json({ error: "unauthorized" }, 401);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const id = String(body.id ?? "");
  const status = String(body.status ?? "") as PhotoRequestStatus;
  if (!id || (status !== "new" && status !== "done")) {
    return json({ error: "bad_params" }, 400);
  }
  try {
    await setPhotoRequestStatus(id, status);
    return json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
}
