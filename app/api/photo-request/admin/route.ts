import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  getPhotoRequestById,
  listPhotoRequests,
  markPhotoRequestNotified,
  setPhotoRequestStatus,
  tallyPhotoRequests,
  type PhotoRequestStatus,
} from "@/lib/photo-requests";
import {
  sendRequestEmail,
  type RequestEmailKind,
} from "@/lib/send-request-email";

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


/** 관리: 신청자에게 알림 메일 발송 (kind=uploaded|newyear) */
export async function POST(req: NextRequest) {
  if (!isValidAdmin(req)) return json({ error: "unauthorized" }, 401);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const id = String(body.id ?? "");
  const kind = String(body.kind ?? "") as RequestEmailKind;
  if (!id || (kind !== "uploaded" && kind !== "newyear")) {
    return json({ error: "bad_params" }, 400);
  }

  try {
    const row = await getPhotoRequestById(id);
    if (!row) return json({ error: "not_found" }, 404);
    if (!row.email) return json({ error: "no_email" }, 400);

    const sent = await sendRequestEmail({
      to: row.email,
      player: row.player,
      kind,
    });
    if (!sent.ok) return json({ error: sent.error }, 502);

    await markPhotoRequestNotified(id);
    return json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
}
