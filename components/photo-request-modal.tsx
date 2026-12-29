"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Send, Check } from "lucide-react";
import {
  TIER_TEAMS,
  getPhotoRequestRoster,
  rosterPlayerLabel,
  type TierTeamId,
} from "@/lib/players-roster";

const CUSTOM = "__custom__";

// 환경변수로 신청 받기 on/off. "false" 면 마감. (미설정이면 열림)
const REQUESTS_OPEN =
  (process.env.NEXT_PUBLIC_REQUESTS_OPEN ?? "true").toLowerCase() !== "false";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function PhotoRequestModal({ open, onClose }: Props) {
  const [teamId, setTeamId] = useState<TierTeamId | "">("");
  const [playerVal, setPlayerVal] = useState<string>(""); // 로스터 라벨 or CUSTOM
  const [customPlayer, setCustomPlayer] = useState("");
  const [email, setEmail] = useState("");
  const [memo, setMemo] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const roster = useMemo(
    () => (teamId ? getPhotoRequestRoster(teamId) : []),
    [teamId]
  );

  // ESC 닫기 + 바디 스크롤 잠금. (폼 초기화는 부모가 key로 리마운트해 처리)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  const teamLabel = TIER_TEAMS.find((t) => t.id === teamId)?.label ?? "";
  const isCustom = playerVal === CUSTOM;
  const resolvedPlayer = isCustom ? customPlayer.trim() : playerVal;
  const canSubmit = Boolean(teamId && resolvedPlayer) && !sending;

  async function submit() {
    if (!canSubmit) return;
    setSending(true);
    setErr(null);
    try {
      const res = await fetch("/api/photo-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          team: teamLabel,
          player: resolvedPlayer,
          isCustom,
          email: email.trim() || undefined,
          memo: memo.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(
          data.error === "invalid_email"
            ? "이메일 형식을 확인해 주세요."
            : "신청에 실패했어요. 잠시 후 다시 시도해 주세요."
        );
        setSending(false);
        return;
      }
      setDone(true);
    } catch {
      setErr("신청에 실패했어요. 잠시 후 다시 시도해 주세요.");
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/10 bg-[#141416] text-zinc-100 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">📸 사진 신청</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              보고 싶은 팀·선수를 신청하면 많이 들어온 선수 위주로 찍어 올려요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!REQUESTS_OPEN ? (
          <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
            <span className="text-4xl" aria-hidden>🙏</span>
            <p className="text-sm font-semibold text-white">지금은 신청을 잠깐 쉬어가요</p>
            <p className="text-xs leading-relaxed text-zinc-400">
              신청이 너무 많이 들어와서 잠시 마감했어요!
              <br />
              들어온 신청부터 차근차근 올리고,
              <br />
              정리되면 다시 열게요 :)
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 rounded-lg bg-amber-400 px-5 py-2 text-sm font-semibold text-black transition hover:bg-amber-300"
            >
              닫기
            </button>
          </div>
        ) : done ? (
          <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-400/15">
              <Check className="h-7 w-7 text-amber-300" />
            </div>
            <p className="text-sm font-semibold text-white">신청이 접수됐어요!</p>
            <p className="text-xs text-zinc-400">
              {email.trim()
                ? "사진이 올라오면 적어주신 이메일로 알려드릴게요."
                : "많이 들어온 선수 위주로 찍어서 올릴게요. 고마워요 :)"}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 rounded-lg bg-amber-400 px-5 py-2 text-sm font-semibold text-black transition hover:bg-amber-300"
            >
              닫기
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 px-5 py-5">
            {/* 팀 */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                팀 <span className="text-amber-300">*</span>
              </label>
              <select
                value={teamId}
                onChange={(e) => {
                  setTeamId(e.target.value as TierTeamId | "");
                  setPlayerVal("");
                  setCustomPlayer("");
                }}
                className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25"
              >
                <option value="">팀을 선택하세요</option>
                {TIER_TEAMS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 선수 */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                선수 <span className="text-amber-300">*</span>
              </label>
              <select
                value={playerVal}
                onChange={(e) => setPlayerVal(e.target.value)}
                disabled={!teamId}
                className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25 disabled:opacity-40"
              >
                <option value="">
                  {teamId ? "선수를 선택하세요" : "먼저 팀을 선택하세요"}
                </option>
                {roster.map((p) => {
                  const label = rosterPlayerLabel(p);
                  return (
                    <option key={p.no} value={label}>
                      {label}
                    </option>
                  );
                })}
                {teamId ? (
                  <option value={CUSTOM}>+ 목록에 없어요 (직접 입력)</option>
                ) : null}
              </select>
              {isCustom ? (
                <input
                  type="text"
                  value={customPlayer}
                  onChange={(e) => setCustomPlayer(e.target.value)}
                  placeholder="선수 이름을 적어주세요 (예: 신인 OOO)"
                  maxLength={40}
                  className="mt-2 w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25"
                />
              ) : null}
            </div>

            {/* 이메일 */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                이메일 <span className="text-zinc-600">(선택)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="사진 올라오면 알림 받을 이메일"
                maxLength={120}
                className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25"
              />
            </div>

            {/* 메모 */}
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                한줄 메모 <span className="text-zinc-600">(선택)</span>
              </label>
              <input
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="예: 이번 흥국생명전 사진이요!"
                maxLength={300}
                className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-600 focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25"
              />
            </div>

            {err ? (
              <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {err}
              </p>
            ) : null}

            <button
              type="button"
              onClick={submit}
              disabled={!canSubmit}
              className="mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-3 text-sm font-semibold text-black transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
              {sending ? "신청 중…" : "신청하기"}
            </button>
            <p className="text-center text-[11px] text-zinc-500">
              신청 내용은 저만 확인해요~! 모든 신청을 다 올릴 순 없겠지만 있는 건 최대한!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
