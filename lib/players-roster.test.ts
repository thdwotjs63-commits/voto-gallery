import { describe, expect, it } from "vitest";
import {
  PLAYERS_ROSTER,
  TIER_TEAMS,
  TIER_TEAMS_CORE,
  findRosterPlayer,
  getPhotoRequestRoster,
  getVisibleTierTeams,
  rosterPlayerLabel,
  rosterPlayerUrl,
  type TierTeamId,
} from "./players-roster";
import { chartTitle, tierChartExportScale } from "./tier-chart";

describe("players-roster", () => {
  it("has 7 core teams and optional 원더독스 as 8th", () => {
    expect(TIER_TEAMS_CORE.map((t) => t.id)).toEqual([
      "현대건설",
      "흥국생명",
      "정관장",
      "GS칼텍스",
      "한국도로공사",
      "IBK기업은행",
      "SOOP",
    ]);
    expect(TIER_TEAMS.map((t) => t.id)).toEqual([...TIER_TEAMS_CORE.map((t) => t.id), "원더독스"]);
    expect(getVisibleTierTeams(false)).toHaveLength(7);
    expect(getVisibleTierTeams(true)).toHaveLength(8);
    expect(getVisibleTierTeams(true).at(-1)?.id).toBe("원더독스");
    expect(getVisibleTierTeams(true).at(-1)?.color).toBe("#D55329");

    const coreTotal = TIER_TEAMS_CORE.reduce((n, t) => n + PLAYERS_ROSTER[t.id].length, 0);
    expect(coreTotal).toBe(121);
    expect(PLAYERS_ROSTER["원더독스"]).toHaveLength(17);
  });

  it("parses Hyundai #3 Kim Dain and builds NFC-encoded url", () => {
    const p = findRosterPlayer("현대건설", 3);
    expect(p?.name).toBe("김다인");
    expect(p?.photo.startsWith("3 ")).toBe(true);
    const url = rosterPlayerUrl("현대건설", p!);
    expect(url.startsWith("/players/")).toBe(true);
    expect(url).toContain("%20");
    expect(url).toContain(encodeURIComponent("현대건설".normalize("NFC")));
    expect(url).toContain(encodeURIComponent("3 김다인.webp".normalize("NFC")));
    expect(url).not.toContain("%E1%84%");
    expect(url).not.toContain("%25");
  });

  it("builds NFC jpg url for 원더독스 staff without jersey display", () => {
    const coach = findRosterPlayer("원더독스", 901);
    expect(coach?.name).toBe("감독 김연경");
    expect(coach?.showNo).toBe(false);
    expect(rosterPlayerLabel(coach!)).toBe("감독 김연경");
    expect(coach?.photo.endsWith(".jpg")).toBe(true);

    const url = rosterPlayerUrl("원더독스", coach!);
    expect(url).toContain(encodeURIComponent("원더독스".normalize("NFC")));
    expect(url).toContain(encodeURIComponent("감독 김연경.jpg".normalize("NFC")));
    expect(url.endsWith(".jpg") || url.includes(".jpg")).toBe(true);
    expect(url).not.toContain("%25");

    const inkusi = findRosterPlayer("원더독스", 3);
    expect(rosterPlayerLabel(inkusi!)).toBe("3 인쿠시");
  });

  it("adds Hyundai 19 정가영 and 23 김윤우 to the photo request roster in jersey order", () => {
    const labels = getPhotoRequestRoster("현대건설").map(rosterPlayerLabel);
    expect(labels).toContain("19 정가영");
    expect(labels).toContain("23 김윤우");
    expect(labels.indexOf("19 정가영")).toBe(labels.indexOf("18 한미르") + 1);
    expect(labels.indexOf("23 김윤우")).toBe(labels.indexOf("21 조던") + 1);
    expect(PLAYERS_ROSTER["현대건설"].some((p) => p.no === 19 || p.no === 23)).toBe(
      false
    );
  });

  it("adds season roster updates to the photo request dropdown and drops released or transferred players", () => {
    const expected: Partial<Record<TierTeamId, readonly string[]>> = {
      GS칼텍스: ["13 박은빈", "16 오해솔"],
      한국도로공사: ["15 김현아", "20 유다은", "21 나민지"],
      흥국생명: ["5 홍수화", "22 노윤아", "24 강민주"],
      IBK기업은행: ["6 곽도연", "10 오드리박"],
      정관장: ["1 오세인", "2 김아중", "11 김다솔"],
      SOOP: ["3 이혜수", "6 김미주", "7 김주솔"],
      원더독스: ["5 김윤하", "13 윤결", "15 츠바키"],
    };

    for (const [teamId, labels] of Object.entries(expected)) {
      const rosterLabels = getPhotoRequestRoster(teamId as TierTeamId).map(
        rosterPlayerLabel
      );
      for (const label of labels) {
        expect(rosterLabels).toContain(label);
      }
    }

    expect(getPhotoRequestRoster("IBK기업은행").map(rosterPlayerLabel)).not.toContain(
      "18 강유정"
    );
    expect(getPhotoRequestRoster("원더독스").map(rosterPlayerLabel)).not.toContain(
      "18 김다솔"
    );
    expect(PLAYERS_ROSTER["IBK기업은행"].some((p) => p.name === "강유정")).toBe(true);
    expect(PLAYERS_ROSTER["원더독스"].some((p) => p.name === "김다솔")).toBe(true);
  });
});

describe("tier-chart title", () => {
  it("prefixes KOVO label", () => {
    expect(chartTitle("취향표")).toBe("KOVO 여자배구 취향표");
    expect(chartTitle("취향파괴범")).toBe("KOVO 여자배구 취향파괴범");
  });
});

describe("tier-chart export scale", () => {
  it("keeps export scale between 2 and 3", () => {
    const scale = tierChartExportScale();
    expect(scale).toBeGreaterThanOrEqual(2);
    expect(scale).toBeLessThanOrEqual(3);
  });
});
