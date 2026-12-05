"use client";

import Link from "next/link";
import { useClock } from "@/lib/clock";
import {
  debutAnniversaryLabel,
  debutAnniversaryYears,
} from "@/lib/debut-anniversary";

// 축하 전용 배너 — 개막 배너와 구분되도록 금빛 그라데이션 + 은은한 광택
const BANNER_SURFACE =
  "rounded-2xl border border-amber-200/40 bg-gradient-to-r from-[#B4883B]/85 via-[#C99A4A]/82 to-[#8E5CC0]/82 text-white shadow-[0_10px_28px_rgba(120,70,30,0.32)] backdrop-blur-md";

/** 홈 히어로 위 데뷔 기념일 축하 배너 — 기념일 당일에만 그린다 */
export function DebutAnniversaryBanner({ className = "" }: { className?: string }) {
  const now = useClock();
  if (now === null) return null;

  const years = debutAnniversaryYears(new Date(now));
  if (years === null) return null;

  return (
    <div className={className}>
      <Link
        href="/records"
        aria-label={`김다인 선수 데뷔 ${years}주년 축하 — 통산 기록 보기`}
        className={`mx-auto flex max-w-[1100px] items-center justify-center break-keep px-4 py-2.5 text-center transition active:scale-[0.99] sm:px-5 sm:py-3 ${BANNER_SURFACE}`}
      >
        <p className="text-[14px] font-extrabold leading-snug tracking-wide sm:text-[16px]">
          {debutAnniversaryLabel(years)}
        </p>
      </Link>
    </div>
  );
}
