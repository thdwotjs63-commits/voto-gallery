"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  PhotoRequestRow,
  PhotoRequestTally,
} from "@/lib/photo-requests";

const PW_KEY = "voto-request-admin-pw";

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function RequestAdminClient() {
  const [pw, setPw] = useState("");
  const [authed, setAuthed] = useState(false);
  const [tally, setTally] = useState<PhotoRequestTally[]>([]);
  const [rows, setRows] = useState<PhotoRequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (password: string) => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch("/api/photo-request/admin", {
        headers: { "x-admin-password": encodeURIComponent(password) },
        cache: "no-store",
      });
      if (res.status === 401) {
        setErr("비밀번호가 틀렸어요.");
        setAuthed(false);
        setLoading(false);
        return;
      }
      if (!res.ok) {
        setErr("불러오기에 실패했어요.");
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        tally: PhotoRequestTally[];
        rows: PhotoRequestRow[];
      };
      setTally(data.tally ?? []);
      setRows(data.rows ?? []);
      setPw(password);
      setAuthed(true);
      try {
        sessionStorage.setItem(PW_KEY, password);
      } catch {
        /* ignore */
      }
    } catch {
      setErr("불러오기에 실패했어요.");
    } finally {
      setLoading(false);
    }
  }, []);

  // 세션에 저장된 비번 있으면 자동 로드
  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(PW_KEY) ?? "";
    } catch {
      /* ignore */
    }
    if (saved) {
      // 마운트 후 비동기로 로드 (effect 본문에서 동기 setState 회피)
      const id = setTimeout(() => void load(saved), 0);
      return () => clearTimeout(id);
    }
  }, [load]);

  const [sendingId, setSendingId] = useState<string | null>(null);

  async function notify(row: PhotoRequestRow, kind: "uploaded" | "newyear") {
    if (!row.email || sendingId) return;
    const label = kind === "uploaded" ? "사진 올림" : "신년인사";
    if (!window.confirm(`${row.email} 로\n"${label}" 메일을 보낼까요?`)) return;
    setSendingId(row.id);
    try {
      const res = await fetch("/api/photo-request/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": encodeURIComponent(pw),
        },
        body: JSON.stringify({ id: row.id, kind }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        window.alert("발송 실패: " + (data.error ?? res.status));
      } else {
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id
              ? { ...r, notifiedAt: new Date().toISOString() }
              : r
          )
        );
      }
    } catch {
      window.alert("발송에 실패했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setSendingId(null);
    }
  }

  async function toggleStatus(row: PhotoRequestRow) {
    const next = row.status === "done" ? "new" : "done";
    // 낙관적 업데이트
    setRows((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, status: next } : r))
    );
    try {
      await fetch("/api/photo-request/admin", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": encodeURIComponent(pw),
        },
        body: JSON.stringify({ id: row.id, status: next }),
      });
    } catch {
      /* 실패 시 재로딩으로 복구 */
      void load(pw);
    }
  }

  if (!authed) {
    return (
      <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
        <h1 className="text-lg font-bold text-white">사진 신청 관리</h1>
        <input
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void load(pw);
          }}
          placeholder="관리 비밀번호"
          className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25"
        />
        {err ? <p className="text-xs text-rose-300">{err}</p> : null}
        <button
          type="button"
          onClick={() => void load(pw)}
          disabled={loading || !pw}
          className="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-amber-300 disabled:opacity-40"
        >
          {loading ? "확인 중…" : "열기"}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold text-white">사진 신청 관리</h1>
        <button
          type="button"
          onClick={() => void load(pw)}
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
        >
          새로고침
        </button>
      </div>

      {/* 선수별 집계 */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-amber-200">
          선수별 집계 (많이 들어온 순)
        </h2>
        {tally.length === 0 ? (
          <p className="text-sm text-zinc-500">아직 신청이 없어요.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-white/10">
            <table className="w-full text-sm">
              <thead className="bg-white/5 text-xs text-zinc-400">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">선수</th>
                  <th className="px-3 py-2 text-left font-medium">팀</th>
                  <th className="px-3 py-2 text-right font-medium">신청</th>
                  <th className="px-3 py-2 text-right font-medium">미처리</th>
                  <th className="px-3 py-2 text-right font-medium">이메일</th>
                </tr>
              </thead>
              <tbody>
                {tally.map((t, i) => (
                  <tr
                    key={`${t.team}-${t.player}`}
                    className="border-t border-white/5 text-zinc-200"
                  >
                    <td className="px-3 py-2 font-medium">
                      <span className="mr-1.5 tabular-nums text-zinc-500">
                        {i + 1}
                      </span>
                      {t.player}
                    </td>
                    <td className="px-3 py-2 text-zinc-400">{t.team}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-amber-200">
                      {t.total}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-zinc-300">
                      {t.pending}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-zinc-500">
                      {t.withEmail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 개별 신청 목록 */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-amber-200">
          개별 신청 ({rows.length})
        </h2>
        <div className="flex flex-col gap-2">
          {rows.map((r) => (
            <div
              key={r.id}
              className={`rounded-xl border px-4 py-3 ${
                r.status === "done"
                  ? "border-white/5 bg-white/[0.02] opacity-60"
                  : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    {r.player}
                    <span className="ml-2 text-xs font-normal text-zinc-500">
                      {r.team}
                      {r.isCustom ? " · 직접입력" : ""}
                    </span>
                  </p>
                  {r.memo ? (
                    <p className="mt-1 text-xs text-zinc-300">“{r.memo}”</p>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
                    <span>{fmtDate(r.createdAt)}</span>
                    {r.email ? (
                      <span className="text-zinc-400">✉ {r.email}</span>
                    ) : (
                      <span className="text-zinc-600">이메일 없음</span>
                    )}
                    {r.notifiedAt ? (
                      <span className="text-emerald-400/80">알림 발송됨</span>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => void toggleStatus(r)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      r.status === "done"
                        ? "border border-white/15 bg-white/5 text-zinc-400 hover:bg-white/10"
                        : "bg-amber-400 text-black hover:bg-amber-300"
                    }`}
                  >
                    {r.status === "done" ? "되돌리기" : "처리완료"}
                  </button>
                  {r.email ? (
                    <div className="flex flex-col items-end gap-1">
                      <button
                        type="button"
                        disabled={sendingId === r.id}
                        onClick={() => void notify(r, "uploaded")}
                        className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-40"
                      >
                        📸 사진 올렸어요
                      </button>
                      <button
                        type="button"
                        disabled={sendingId === r.id}
                        onClick={() => void notify(r, "newyear")}
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-40"
                      >
                        🎉 신년인사
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
