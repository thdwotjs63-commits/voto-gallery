"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import type { EriLetter } from "@/lib/eri-letters";

const PASSCODE = "eri1202";
const UNLOCK_KEY = "eri-letters-unlocked";
const UNLOCK_EVENT = "eri-letters-unlock-change";

function readUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}
function writeUnlocked() {
  try {
    sessionStorage.setItem(UNLOCK_KEY, "1");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(UNLOCK_EVENT));
}
function subscribeUnlocked(onChange: () => void) {
  window.addEventListener(UNLOCK_EVENT, onChange);
  return () => window.removeEventListener(UNLOCK_EVENT, onChange);
}

function formatDate(d: string): string {
  const [y, m, day] = d.split("-");
  if (!y || !m || !day) return d;
  return `${y}.${m}.${day}`;
}

/** 자물쇠 화면 — 링크를 우연히 연 사람을 막는다(진짜 보호는 아님). */
function Gate({ onUnlock }: { onUnlock: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (value.trim().toLowerCase() === PASSCODE) {
      writeUnlocked();
      onUnlock();
      return;
    }
    setError(true);
    setValue("");
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#0c0c0e] px-6 text-zinc-100">
      <form onSubmit={submit} className="flex w-full max-w-xs flex-col items-center text-center">
        <img
          src="/letters/pooh.webp"
          alt=""
          width={150}
          height={146}
          className="mb-1 w-[150px] rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
        />
        <p className="mt-4 text-[11px] font-bold tracking-[0.25em] text-amber-400/80">
          FOR ERI · 薛翼枝
        </p>
        <h1 className="mt-3 break-keep text-2xl font-extrabold leading-snug text-white">
          给你的信
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          我猜你读我手写的中文信时，<br />大概会是这种表情，<br />所以准备了这个页面。😅
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
          看不懂我的字也没关系，<br />这里有打好的原文。
        </p>
        <label htmlFor="eri-pass" className="sr-only">密码</label>
        <input
          id="eri-pass"
          type="password"
          inputMode="text"
          autoComplete="off"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(false); }}
          placeholder="密码"
          className="mt-6 w-full rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-center text-base tracking-widest text-white outline-none transition focus:border-amber-400/60"
        />
        {error ? (
          <p className="mt-2 text-xs text-rose-400">密码不对，再试一次 🥲</p>
        ) : null}
        <button
          type="submit"
          className="mt-4 w-full rounded-xl bg-amber-400/90 px-4 py-3 text-sm font-bold text-[#1a1205] transition hover:bg-amber-300 active:scale-[0.99]"
        >
          打开
        </button>
      </form>
    </main>
  );
}

/** 편지 한 통 — 종이 느낌으로 읽기 좋게. */
function LetterView({ letter, onBack, hasList }: { letter: EriLetter; onBack: () => void; hasList: boolean }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-20 pt-8">
      {hasList ? (
        <button
          type="button"
          onClick={onBack}
          className="mb-5 inline-flex items-center gap-1 text-sm text-zinc-400 transition hover:text-zinc-200"
        >
          ← 信件列表
        </button>
      ) : null}
      <article className="rounded-3xl bg-[#faf6ef] px-6 py-9 text-[#2a241c] shadow-[0_12px_40px_rgba(0,0,0,0.4)] sm:px-10 sm:py-12 [color-scheme:light]">
        <p className="text-[11px] font-bold tracking-[0.2em] text-amber-700/80">
          {formatDate(letter.date)}
        </p>
        <h1 className="mt-2 break-keep text-xl font-extrabold leading-snug text-[#1f1a13] sm:text-2xl">
          {letter.title}
        </h1>
        <div className="mt-6 space-y-4 text-[16px] leading-[2] tracking-wide sm:text-[17px]">
          {letter.body.split("\n\n").map((para, i) => (
            <p key={i} className="whitespace-pre-wrap break-keep">
              {para}
            </p>
          ))}
        </div>
      </article>
    </div>
  );
}

export function EriLettersClient({
  letters,
  backHref,
}: {
  letters: EriLetter[];
  backHref: string;
}) {
  const stored = useSyncExternalStore<boolean | null>(subscribeUnlocked, readUnlocked, () => null);
  const [unlockedNow, setUnlockedNow] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const unlocked = unlockedNow || stored === true;

  if (stored === null && !unlockedNow) {
    return <div className="min-h-dvh bg-[#0c0c0e]" />;
  }
  if (!unlocked) {
    return <Gate onUnlock={() => setUnlockedNow(true)} />;
  }

  // 편지가 한 통뿐이면 바로 그 편지를 연다(목록 생략).
  const single = letters.length === 1;
  const current = openId ? letters.find((l) => l.id === openId) : single ? letters[0] : null;

  if (current) {
    return (
      <main className="min-h-dvh bg-[#0c0c0e]">
        <LetterView
          letter={current}
          hasList={!single}
          onBack={() => setOpenId(null)}
        />
      </main>
    );
  }

  // 편지 목록
  return (
    <main className="min-h-dvh bg-[#0c0c0e] text-zinc-100">
      <div className="mx-auto w-full max-w-md px-5 pb-20 pt-10">
        <Link href={backHref} className="text-sm text-zinc-400 transition hover:text-zinc-200">
          ← 薛翼枝
        </Link>
        <header className="mt-6 text-center">
          <span className="text-3xl" aria-hidden>💌</span>
          <h1 className="mt-3 text-2xl font-extrabold text-white">给你的信</h1>
          <p className="mt-2 text-sm text-zinc-400">
            来自一位韩国球迷 · 共 {letters.length} 封
          </p>
        </header>
        <ul className="mt-8 flex flex-col gap-3">
          {letters.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => setOpenId(l.id)}
                className="group flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-left transition hover:border-amber-400/40 hover:bg-white/[0.08]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-lg" aria-hidden>
                  ✉️
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-white">{l.title}</span>
                  <span className="block text-xs text-zinc-400">{formatDate(l.date)}</span>
                </span>
                <span className="text-zinc-600 transition group-hover:text-amber-300" aria-hidden>→</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
