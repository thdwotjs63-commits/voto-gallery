import { describe, expect, it } from "vitest";
import { buildBoothCompositeFileName, buildBoothOriginalFileName } from "./photo-booth";
import {
  DAENI_BOOTH_VARIANT,
  JIYUN_BOOTH_VARIANT,
  boothVariantFromQuery,
} from "./booth-variants";

describe("booth variants", () => {
  const date = new Date("2026-12-26T12:00:00");
  const jiyunOpts = {
    prefix: JIYUN_BOOTH_VARIANT.fileNamePrefix,
    includeFrameId: JIYUN_BOOTH_VARIANT.includeFrameIdInFileName,
  };

  it("names jiyun files without frame id", () => {
    expect(buildBoothCompositeFileName("jiyun", 1, date, jiyunOpts)).toBe("jiyun-4cut-20261226-001.jpg");
    expect(buildBoothOriginalFileName("jiyun", 1, 3, date, jiyunOpts)).toBe(
      "jiyun-4cut-20261226-001-4.jpg"
    );
  });

  it("keeps daeni names unchanged", () => {
    expect(buildBoothCompositeFileName("daein", 2, date)).toBe("daeni-4cut-daein-20261226-002.jpg");
  });

  it("uses separate sequence keys", () => {
    expect(JIYUN_BOOTH_VARIANT.seqStorageKey).not.toBe(DAENI_BOOTH_VARIANT.seqStorageKey);
    expect(DAENI_BOOTH_VARIANT.seqStorageKey).toBe("voto-photo-booth-seq");
  });

  it("resolves /p query", () => {
    expect(boothVariantFromQuery("jiyun").id).toBe("jiyun");
    expect(boothVariantFromQuery(undefined).id).toBe("daeni");
    expect(boothVariantFromQuery("other").id).toBe("daeni");
    expect(boothVariantFromQuery(["jiyun"]).id).toBe("jiyun");
  });
});
