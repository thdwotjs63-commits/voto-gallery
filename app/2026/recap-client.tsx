"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RECAP_2026, type RecapMonth } from "@/lib/recap-2026";

function fmtDate(d: string): string {
  // 261227 -> 12.27
  if (d.length !== 6) return d;
  return `${Number(d.slice(2, 4))}.${Number(d.slice(4, 6))}`;
}

/** "261227 3라운드 수퍼스전" -> "3라운드 수퍼스전" (앞 날짜 6자리 제거) */
function cleanLabel(label: string): string {
  return label.replace(/^\d{6}\s*/, "").trim();
}

/** 스크롤 진입 시 보이게 */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setShown(true);
            io.disconnect();
          }
        }
      },
      { threshold: 0.18 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, shown };
}

function MonthSection({ month }: { month: RecapMonth }) {
  const { ref, shown } = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      className="relative mx-auto flex min-h-[90vh] w-full max-w-5xl flex-col justify-center px-5 py-20 sm:px-8"
    >
      {/* 큰 월 숫자 (배경) */}
      <div
        aria-hidden
        className={`pointer-events-none absolute left-2 top-10 select-none text-[28vw] font-black leading-none text-white/[0.04] transition-all duration-1000 sm:text-[200px] ${
          shown ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
        }`}
      >
        {String(month.m).padStart(2, "0")}
      </div>

      {/* 월 헤더 */}
      <div
        className={`relative z-10 mb-8 transition-all duration-700 ${
          shown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
        }`}
      >
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-amber-300/90">
          {month.name} · {month.tag}
        </p>
        <h2 className="mt-2 text-3xl font-black text-white sm:text-5xl">
          {month.name}의 다인이
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          이 달 사진 {month.total}장
        </p>
      </div>

      {/* 사진 카드 가로 스크롤 */}
      <div className="relative z-10 -mx-5 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex gap-4">
          {month.photos.map((p, i) => (
            <figure
              key={p.id}
              className={`group relative shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-zinc-900 shadow-[0_12px_40px_rgba(0,0,0,0.5)] transition-all duration-700 ${
                shown ? "translate-y-0 opacity-100" : "translate-y-10 opacity-0"
              }`}
              style={{
                width: p.ratio === "landscape" ? "320px" : "210px",
                transitionDelay: `${Math.min(i * 90, 600)}ms`,
              }}
            >
              <img
                src={p.src}
                alt={`${month.name} ${cleanLabel(p.label)}`.trim()}
                loading="lazy"
                className="h-[300px] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                referrerPolicy="no-referrer"
              />
              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3">
                <p className="line-clamp-2 text-sm font-bold leading-tight text-white">
                  {cleanLabel(p.label) || "경기"}
                </p>
                <p className="mt-0.5 text-xs text-zinc-300">
                  {fmtDate(p.date)}
                  {p.location ? ` · ${p.location}` : ""}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Recap2026Client() {
  const [entered, setEntered] = useState(false);
  const r = RECAP_2026;

  // 인트로 자동 전환 (스크롤 유도)
  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 2200);
    return () => clearTimeout(t);
  }, []);

  // 녹화 전용 자동 스크롤: /2026?auto=1 로 들어오면 인트로 후 끝까지 부드럽게 스크롤
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("auto") !== "1") return;
    const speed = Number(params.get("speed") || "60"); // px/초
    let raf = 0;
    let last = 0;
    let running = false;
    const startDelay = Number(params.get("delay") || "2600");
    const step = (ts: number) => {
      if (!last) last = ts;
      const dt = (ts - last) / 1000;
      last = ts;
      const max = document.body.scrollHeight - window.innerHeight;
      if (window.scrollY < max - 2) {
        window.scrollBy(0, speed * dt);
        raf = requestAnimationFrame(step);
      } else {
        running = false;
      }
    };
    const startTimer = setTimeout(() => {
      running = true;
      raf = requestAnimationFrame(step);
    }, startDelay);
    return () => {
      clearTimeout(startTimer);
      if (running) cancelAnimationFrame(raf);
    };
  }, []);

  // 인트로 떠다니는 카드: 각 월 첫 사진 모아 흩뿌림
  const floatCards = r.months.map((m) => m.photos[0]).filter(Boolean).slice(0, 12);

  return (
    <div className="min-h-screen bg-black text-white">
      {/* ===== 인트로 ===== */}
      <section className="relative flex h-screen w-full items-center justify-center overflow-hidden">
        {/* 떠다니는 카드들 */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {floatCards.map((p, i) => {
            const angle = (i / floatCards.length) * Math.PI * 2;
            const radius = 30 + (i % 3) * 8;
            const x = 50 + Math.cos(angle) * radius;
            const y = 50 + Math.sin(angle) * radius * 0.8;
            return (
              <img
                key={p.id}
                src={p.src}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute w-24 rounded-xl border border-white/10 object-cover opacity-0 shadow-2xl sm:w-32"
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  height: "160px",
                  transform: `translate(-50%, -50%) rotate(${(i % 2 ? 1 : -1) * (6 + (i % 4) * 3)}deg)`,
                  animation: `floatIn 1s ease-out ${i * 0.08}s forwards, bob ${4 + (i % 3)}s ease-in-out ${1 + i * 0.1}s infinite`,
                }}
              />
            );
          })}
        </div>

        {/* 중앙 타이틀 */}
        <div className="relative z-10 text-center">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.3em] text-amber-300">
            DAENI.KR
          </p>
          <h1 className="text-[22vw] font-black leading-none tracking-tighter text-white drop-shadow-[0_8px_30px_rgba(0,0,0,0.6)] sm:text-[180px]">
            2026
          </h1>
          <p className="mt-2 text-lg text-zinc-300 sm:text-2xl">
            다인이와 함께한 {r.totalPhotos.toLocaleString()}장의 순간
          </p>
          <div
            className={`mt-10 transition-opacity duration-700 ${entered ? "opacity-100" : "opacity-0"}`}
          >
            <p className="animate-bounce text-sm text-zinc-500">↓ 스크롤해서 1년을 되돌아봐요</p>
          </div>
        </div>
      </section>

      {/* ===== 숫자 요약 ===== */}
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-10 px-5 py-28 text-center">
        <div>
          <p className="text-6xl font-black text-amber-300 sm:text-7xl">
            {r.totalPhotos.toLocaleString()}
          </p>
          <p className="mt-2 text-zinc-400">장의 사진이 쌓였어요</p>
        </div>
        <div>
          <p className="text-6xl font-black text-white sm:text-7xl">56</p>
          <p className="mt-2 text-zinc-400">일을 다인이와 함께 보냈어요</p>
        </div>
        <div>
          <p className="text-6xl font-black text-white sm:text-7xl">12</p>
          <p className="mt-2 text-zinc-400">달 내내, 한 달도 빠짐없이</p>
        </div>
      </section>

      {/* ===== 월별 섹션 ===== */}
      {r.months.map((m) => (
        <MonthSection key={m.m} month={m} />
      ))}

      {/* ===== 마무리 ===== */}
      <section className="mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center gap-6 px-5 py-28 text-center">
        <h2 className="font-black leading-[0.95] text-white">
          <span className="block text-[26vw] tracking-tighter sm:text-[200px]">2026,</span>
          <span className="mt-1 block text-[11.5vw] sm:text-[88px]">고마웠어요 💛💚</span>
        </h2>
        <p className="leading-relaxed text-zinc-400">
          올 한 해도 다인이의 모든 순간을 담았어요.
          <br />
          2027년에도 코트 위의 다인이를 응원할게요.
        </p>
        <div className="mt-6 flex items-center justify-center">
          <Link
            href="/"
            className="rounded-full bg-amber-400 px-7 py-3 text-sm font-bold text-black transition hover:bg-amber-300"
          >
            🏠 daeni.kr 홈으로
          </Link>
        </div>
      </section>

      <style>{`
        @keyframes floatIn {
          from { opacity: 0; transform: translate(-50%, -30%) scale(0.8) rotate(0deg); }
          to   { opacity: 0.55; }
        }
        @keyframes bob {
          0%, 100% { margin-top: 0px; }
          50% { margin-top: -14px; }
        }
        @media (prefers-reduced-motion: reduce) {
          [style*="floatIn"] { animation: none !important; opacity: 0.4 !important; }
        }
      `}</style>
    </div>
  );
}
