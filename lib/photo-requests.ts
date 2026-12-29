import { getSupabaseServerClient } from "./supabase-server";
import { isSupabaseConfigured, supabase } from "./supabase-client";

export type PhotoRequestStatus = "new" | "done";

/** 공개 폼에서 들어오는 신청 입력 */
export type PhotoRequestInput = {
  team: string;
  player: string;
  isCustom: boolean;
  email?: string;
  memo?: string;
};

/** 관리 화면에 내려주는 신청 1건 */
export type PhotoRequestRow = {
  id: string;
  team: string;
  player: string;
  isCustom: boolean;
  email: string | null;
  memo: string | null;
  status: PhotoRequestStatus;
  notifiedAt: string | null;
  createdAt: string;
};

/** 선수별 집계 (많이 들어온 순) */
export type PhotoRequestTally = {
  player: string;
  team: string;
  total: number;
  pending: number;
  withEmail: number;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(s: string | undefined | null, max: number): string {
  return (s ?? "").trim().slice(0, max);
}

/** 공개 신청 저장 (anon). */
export async function insertPhotoRequest(
  input: PhotoRequestInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: "supabase_not_configured" };
  }

  const team = clean(input.team, 40);
  const player = clean(input.player, 60);
  const email = clean(input.email, 120);
  const memo = clean(input.memo, 300);

  if (!team || !player) {
    return { ok: false, error: "team_and_player_required" };
  }
  if (email && !EMAIL_RE.test(email)) {
    return { ok: false, error: "invalid_email" };
  }

  try {
    const { error } = await supabase.from("photo_requests").insert({
      team,
      player,
      is_custom: Boolean(input.isCustom),
      email: email || null,
      memo: memo || null,
      status: "new",
    });
    if (error) {
      console.error("[photo_requests] insert failed:", error.code, error.message);
      return { ok: false, error: "insert_failed" };
    }
    return { ok: true };
  } catch (err) {
    console.error("[photo_requests] insert threw:", err);
    return { ok: false, error: "insert_threw" };
  }
}

type DbRow = {
  id: string;
  team: string;
  player: string;
  is_custom: boolean;
  email: string | null;
  memo: string | null;
  status: string;
  notified_at: string | null;
  created_at: string;
};

function mapRow(r: DbRow): PhotoRequestRow {
  return {
    id: r.id,
    team: r.team,
    player: r.player,
    isCustom: Boolean(r.is_custom),
    email: r.email,
    memo: r.memo,
    status: r.status === "done" ? "done" : "new",
    notifiedAt: r.notified_at,
    createdAt: r.created_at,
  };
}

/** 관리: 전체 신청 목록 (최신순, 최대 1000건) */
export async function listPhotoRequests(): Promise<PhotoRequestRow[]> {
  const db = getSupabaseServerClient();
  const { data, error } = await db
    .from("photo_requests")
    .select("id,team,player,is_custom,email,memo,status,notified_at,created_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("[photo_requests] list failed:", error.code, error.message);
    throw new Error(error.message);
  }
  return ((data as DbRow[] | null) ?? []).map(mapRow);
}

/** 관리: 선수별 집계 (많이 들어온 순) */
export function tallyPhotoRequests(
  rows: readonly PhotoRequestRow[]
): PhotoRequestTally[] {
  const map = new Map<string, PhotoRequestTally>();
  for (const r of rows) {
    const key = `${r.team}__${r.player}`;
    const cur =
      map.get(key) ??
      ({
        player: r.player,
        team: r.team,
        total: 0,
        pending: 0,
        withEmail: 0,
      } as PhotoRequestTally);
    cur.total += 1;
    if (r.status === "new") cur.pending += 1;
    if (r.email) cur.withEmail += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort(
    (a, b) =>
      b.total - a.total ||
      b.pending - a.pending ||
      a.player.localeCompare(b.player)
  );
}

/** 관리: 신청 상태 변경 (new <-> done) */
export async function setPhotoRequestStatus(
  id: string,
  status: PhotoRequestStatus
): Promise<void> {
  const db = getSupabaseServerClient();
  const { error } = await db.from("photo_requests").update({ status }).eq("id", id);
  if (error) {
    console.error("[photo_requests] status update failed:", error.code, error.message);
    throw new Error(error.message);
  }
}

/** 관리: id 로 신청 1건 조회 (발송 시 이메일 확인용) */
export async function getPhotoRequestById(
  id: string
): Promise<PhotoRequestRow | null> {
  const db = getSupabaseServerClient();
  const { data, error } = await db
    .from("photo_requests")
    .select("id,team,player,is_custom,email,memo,status,notified_at,created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[photo_requests] getById failed:", error.code, error.message);
    throw new Error(error.message);
  }
  return data ? mapRow(data as DbRow) : null;
}

/** 관리: 알림 발송 시각 기록 */
export async function markPhotoRequestNotified(id: string): Promise<void> {
  const db = getSupabaseServerClient();
  const { error } = await db
    .from("photo_requests")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    console.error("[photo_requests] notified update failed:", error.code, error.message);
    throw new Error(error.message);
  }
}
