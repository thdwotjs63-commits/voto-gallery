export const BOOTH_SEQ_STORAGE_KEY = "voto-photo-booth-seq";

export function readBoothSequence(storageKey = BOOTH_SEQ_STORAGE_KEY): number {
  try {
    const raw = localStorage.getItem(storageKey);
    const n = parseInt(raw ?? "0", 10);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n;
  } catch {
    return 0;
  }
}

export function writeBoothSequence(value: number, storageKey = BOOTH_SEQ_STORAGE_KEY) {
  try {
    localStorage.setItem(storageKey, String(Math.max(0, Math.floor(value))));
  } catch {
    /* ignore */
  }
}

export function resetBoothSequence(storageKey = BOOTH_SEQ_STORAGE_KEY) {
  writeBoothSequence(0, storageKey);
}

export const BOOTH_KEY_STORAGE_KEY = "voto-photo-booth-key";

export function readBoothKey(): string {
  try {
    return localStorage.getItem(BOOTH_KEY_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeBoothKey(value: string) {
  try {
    if (value) localStorage.setItem(BOOTH_KEY_STORAGE_KEY, value);
    else localStorage.removeItem(BOOTH_KEY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** 다음 저장에 쓸 순번 (1부터)을 반환하고 localStorage 를 갱신 */
export function allocateNextBoothSequence(storageKey = BOOTH_SEQ_STORAGE_KEY): number {
  const next = readBoothSequence(storageKey) + 1;
  writeBoothSequence(next, storageKey);
  return next;
}

export function formatBoothSequenceLabel(seq: number): string {
  return String(seq).padStart(3, "0");
}

function formatBoothDateYmd(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}${mo}${d}`;
}

export type BoothFileNameOptions = {
  /** 기본 "daeni-4cut" */
  prefix?: string;
  /** 기본 true. 프레임이 하나뿐인 페이지는 false */
  includeFrameId?: boolean;
};

export function buildBoothCompositeFileName(
  frameId: string,
  seq: number,
  date = new Date(),
  options: BoothFileNameOptions = {}
): string {
  const prefix = options.prefix ?? "daeni-4cut";
  const tail = `${formatBoothDateYmd(date)}-${formatBoothSequenceLabel(seq)}.jpg`;
  if (options.includeFrameId === false) return `${prefix}-${tail}`;
  const safeId = frameId.replace(/[^a-z0-9-]/gi, "") || "frame";
  return `${prefix}-${safeId}-${tail}`;
}

export function buildBoothOriginalFileName(
  frameId: string,
  seq: number,
  slotIndex: number,
  date = new Date(),
  options: BoothFileNameOptions = {}
): string {
  const base = buildBoothCompositeFileName(frameId, seq, date, options).replace(/\.jpg$/i, "");
  return `${base}-${slotIndex + 1}.jpg`;
}

export function isPhotoBoothMode(searchParams: URLSearchParams): boolean {
  return searchParams.get("booth") === "1";
}

type BoothVisibleFrame = { id: string; boothOnly?: boolean; boothFeatured?: boolean; hidden?: boolean };

/** 행사 모드에서 행사 프레임 줄에 놓일 프레임 */
export function isBoothEventFrame(frame: BoothVisibleFrame): boolean {
  return Boolean(frame.boothOnly || frame.boothFeatured);
}

/** 일반 모드: boothOnly 제외 / 행사 모드: 행사 프레임(boothOnly·boothFeatured)을 맨 앞에. hidden 은 항상 제외 */
export function listFramesForMode<T extends BoothVisibleFrame>(
  frames: readonly T[],
  booth: boolean
): T[] {
  const listed = frames.filter((f) => !f.hidden);
  if (!booth) return listed.filter((f) => !f.boothOnly);
  return [...listed.filter(isBoothEventFrame), ...listed.filter((f) => !isBoothEventFrame(f))];
}

/**
 * 현재 모드에서 보이지 않는 프레임 id 는 무시하고 목록 첫 프레임으로.
 * hidden 프레임은 목록에 없지만 id 를 정확히 지정하면 연다 (boothOnly 면 행사 모드에서만).
 */
export function resolveInitialFrame<T extends BoothVisibleFrame>(
  frames: readonly T[],
  booth: boolean,
  requestedId?: string | null
): T {
  const visible = listFramesForMode(frames, booth);
  const hidden = frames.find(
    (f) => f.hidden && f.id === requestedId && (booth || !f.boothOnly)
  );
  return visible.find((f) => f.id === requestedId) ?? hidden ?? visible[0];
}
