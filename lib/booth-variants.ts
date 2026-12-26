/** 네컷 부스 페이지별 설정 — /photo(다인네컷) 와 외부 의뢰 페이지(/jiyun 등)를 구분 */

export type BoothVariantId = "daeni" | "jiyun";

export type BoothVariant = {
  id: BoothVariantId;
  /** 쿼리 없이도 항상 행사 모드 */
  forceBooth: boolean;
  /** 저장 파일명 앞부분. 다인은 프레임 id 를 붙이고, 의뢰 페이지는 프레임이 하나라 생략 */
  fileNamePrefix: string;
  includeFrameIdInFileName: boolean;
  /** 저장 순번 localStorage 키 (페이지마다 따로 셈) */
  seqStorageKey: string;
  shareTitle: string;
  shareText?: string;
  /** QR 로 여는 /p 페이지 제목 */
  downloadPageTitle: string;
  /** QR 주소 뒤에 붙는 쿼리 — /p 페이지가 이걸 보고 제목을 바꿈 */
  photoPageQuery: string;
};

export const DAENI_BOOTH_VARIANT: BoothVariant = {
  id: "daeni",
  forceBooth: false,
  fileNamePrefix: "daeni-4cut",
  includeFrameIdInFileName: true,
  seqStorageKey: "voto-photo-booth-seq",
  shareTitle: "다인네컷",
  downloadPageTitle: "다인네컷 📸",
  photoPageQuery: "",
};

export const JIYUN_BOOTH_VARIANT: BoothVariant = {
  id: "jiyun",
  forceBooth: true,
  fileNamePrefix: "jiyun-4cut",
  includeFrameIdInFileName: false,
  seqStorageKey: "jiyun-photo-booth-seq",
  shareTitle: "HAPPY JIYUN DAY 네컷",
  shareText: "HAPPY JIYUN DAY 네컷 📸",
  downloadPageTitle: "HAPPY JIYUN DAY 네컷 📸",
  photoPageQuery: "?e=jiyun",
};

/** /p 페이지의 ?e= 값으로 설정 찾기 (모르는 값이면 다인) */
export function boothVariantFromQuery(value: string | string[] | undefined | null): BoothVariant {
  const v = Array.isArray(value) ? value[0] : value;
  return v === JIYUN_BOOTH_VARIANT.id ? JIYUN_BOOTH_VARIANT : DAENI_BOOTH_VARIANT;
}
