"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { RECAP_2026 } from "@/lib/recap-2026";

const RECAP_URL = "/2026";
const POPUP_DISMISS_KEY = "recap-2026-popup-dismissed";

const BANNER_SURFACE =
  "rounded-2xl border border-amber-300/40 bg-gradient-to-r from-[#1b1b1f]/85 to-[#2a2a30]/85 text-white shadow-[0_8px_24px_rgba(0,0,0,0.3)] backdrop-blur-md";

/** 홈 상단 연말결산 배너 */
export function Recap2026Banner({ className = "" }: { className?: string }) {
  return (
    <div className={className}>
      <Link
        href={RECAP_URL}
        className={`mx-auto flex max-w-[1100px] items-center justify-between gap-3 break-keep px-4 py-2.5 text-center transition active:scale-[0.99] sm:px-5 sm:py-3 ${BANNER_SURFACE}`}
      >
        <span className="flex items-center gap-2 text-left">
          <span className="text-lg" aria-hidden>🎬</span>
          <span className="text-[14px] font-extrabold leading-snug tracking-wide sm:text-[16px]">
            다인이 2026 연말결산
            <span className="ml-1.5 font-semibold text-amber-200">
              1년을 되돌아봐요
            </span>
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-black">
          보러가기 →
        </span>
      </Link>
    </div>
  );
}

/** 홈 첫 진입 시 뜨는 연말결산 팝업 (하루 한 번) */
export function Recap2026Popup() {
  const [open, setOpen] = useState(false);
  const r = RECAP_2026;

  useEffect(() => {
    let dismissed = "";
    try {
      dismissed = localStorage.getItem(POPUP_DISMISS_KEY) ?? "";
    } catch {
      /* ignore */
    }
    const today = new Date().toISOString().slice(0, 10);
    if (dismissed === today) return;
    const t = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(t);
  }, []);

  function dismiss() {
    setOpen(false);
    try {
      localStorage.setItem(POPUP_DISMISS_KEY, new Date().toISOString().slice(0, 10));
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  // 인트로용 썸네일 몇 장
  const thumbs = r.months.map((m) => m.photos[0]).filter(Boolean).slice(0, 6);

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={dismiss}
    >
      <div
        className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/10 bg-[#121214] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 썸네일 그리드 */}
        <div className="grid grid-cols-3 gap-0.5 bg-black/40">
          {thumbs.map((p) => (
            <img
              key={p.id}
              src={p.src}
              alt=""
              referrerPolicy="no-referrer"
              className="h-28 w-full object-cover"
            />
          ))}
        </div>

        <div className="px-6 py-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-300">
            DAENI.KR · 2026
          </p>
          <h2 className="mt-2 text-2xl font-black leading-tight">
            다인이와 함께한
            <br />
            {r.totalPhotos.toLocaleString()}장의 순간
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            올 한 해 다인이의 1년을 월별로 되돌아봐요 💛💚
          </p>

          <div className="mt-6 flex flex-col gap-2">
            <Link
              href={RECAP_URL}
              onClick={dismiss}
              className="rounded-full bg-amber-400 px-6 py-3 text-sm font-bold text-black transition hover:bg-amber-300"
            >
              🎬 2026 연말결산 보러가기
            </Link>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-full px-6 py-2 text-xs font-medium text-zinc-500 transition hover:text-zinc-300"
            >
              오늘 그만 보기
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
