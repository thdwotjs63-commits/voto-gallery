/** 김다인 데뷔 기념일 — 홈 배너용 순수 헬퍼 */

/** 데뷔일 (한국 날짜 YYYY-MM-DD). 2017-12-05 프로 데뷔. */
export const DEBUT_DATE_KEY = "2017-12-05";

function seoulDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * 오늘이 데뷔 기념일(월·일 일치)이면 몇 주년인지 반환, 아니면 null.
 * 매년 12/5 당일에만 그 해 연차(2026 → 9주년)를 돌려준다.
 */
export function debutAnniversaryYears(
  now: Date,
  debutKey = DEBUT_DATE_KEY
): number | null {
  const todayKey = seoulDateKey(now);
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const [dy, dm, dd] = debutKey.split("-").map(Number);
  if (!ty || !dy) return null;
  // 월·일이 데뷔일과 같은 날에만
  if (tm !== dm || td !== dd) return null;
  const years = ty - dy;
  if (years <= 0) return null;
  return years;
}

export function debutAnniversaryLabel(years: number): string {
  return `🎉 오늘은 김다인 선수 데뷔 ${years}주년! 축하해요 💙`;
}
