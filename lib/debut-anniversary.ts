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
  return `🎉 오늘은 김다인 선수 데뷔 ${years}주년! 축하해요 💛💚`;
}

/** 데뷔일의 월·일 (MM-DD). 매년 이 날이 기념일. */
export const DEBUT_MONTH_DAY = DEBUT_DATE_KEY.slice(5); // "12-05"

/**
 * 주어진 연도의 데뷔 기념일을 일정표용 이벤트 Match 로 만든다.
 * teamA/teamB 를 비워 "이벤트 전용"으로 처리되게 하고, tournament 에 축하 라벨을 둔다.
 * 데뷔 연도 이전/당해(연차<=0)는 null.
 */
export function debutAnniversaryMatch(
  year: number,
  debutKey = DEBUT_DATE_KEY
): {
  date: string;
  startTime: string;
  category: string;
  tournament: string;
  round: string;
  teamA: string;
  teamB: string;
  venue: string;
  court: string;
  note: string;
  scoreA: string;
  scoreB: string;
  url: string;
  dain: boolean;
  natl: boolean;
  homeAway: string;
  pointRatio: number | null;
  pointRatioA: number | null;
  pointRatioB: number | null;
} | null {
  const debutYear = Number(debutKey.slice(0, 4));
  const years = year - debutYear;
  if (years <= 0) return null;
  const md = debutKey.slice(5); // MM-DD
  return {
    date: `${year}-${md}`,
    startTime: "",
    category: "기념일",
    tournament: `🎉 김다인 데뷔 ${years}주년`,
    round: "",
    teamA: "",
    teamB: "",
    venue: "",
    court: "",
    note: `${debutKey} 프로 데뷔`,
    scoreA: "",
    scoreB: "",
    url: "/records",
    dain: true,
    natl: false,
    homeAway: "",
    pointRatio: null,
    pointRatioA: null,
    pointRatioB: null,
  };
}
