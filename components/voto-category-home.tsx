"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Share2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import {
  DEFAULT_VOTO_CATEGORY,
  VOTO_CATEGORIES,
  getVotoCategoryUrl,
  parseVotoCategoryFromPathSegment,
  type VotoCategoryId,
} from "@/lib/voto-categories";
import type { VotoImage } from "@/lib/voto-gallery-data";
import {
  buildAggregatedTags,
  filterImagesByQuery,
  matchingTagsForQuery,
  type AggregatedSearchTag,
} from "@/lib/voto-search-index";
import { trackGaEvent } from "@/lib/analytics";
import {
  buildPhotoDetailPageUrl,
  buildPhotoShareClipboardText,
} from "@/lib/photo-share";
import { buildMatchPhotoAltFromFilename } from "@/lib/image-alt";
import { triggerPhotoDownload } from "@/lib/photo-download";
import { SiteNav } from "@/components/site-nav";
import { PhotoRequestModal } from "@/components/photo-request-modal";

const BLUR_PLACEHOLDER =
  "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAiIGhlaWdodD0iMTAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjEwIiBoZWlnaHQ9IjEwIiBmaWxsPSIjMjcyNzI3Ii8+PC9zdmc+";

function categoryFromPathname(pathname: string): VotoCategoryId {
  const segment = pathname.replace(/^\/voto\/?/, "").split("/")[0] ?? "";
  return parseVotoCategoryFromPathSegment(segment) ?? DEFAULT_VOTO_CATEGORY;
}

export function VotoCategoryHome({
  initialCategory = DEFAULT_VOTO_CATEGORY,
  initialQuery = "",
  hideChrome = false,
  title,
  subtitle,
  backHref = "/",
  backLabel = "daeni.kr 홈",
  photoApi,
}: {
  initialCategory?: VotoCategoryId;
  /** 페이지 진입 시 자동으로 적용할 검색어 (예: 선수별 /star 페이지). */
  initialQuery?: string;
  /** true 면 카테고리 탭·검색창을 숨기고, 걸린 사진만 보여준다 (선수 전용 갤러리). */
  hideChrome?: boolean;
  /** 헤더 제목 교체 (기본: "배구사진"). */
  title?: string;
  /** 헤더 부제 (선수 소속팀 등). */
  subtitle?: string;
  /** 뒤로가기 링크 경로 (기본: 홈 "/"). 선수 사진 페이지에선 그 선수 허브로. */
  backHref?: string;
  /** 뒤로가기 링크 라벨 (기본: "daeni.kr 홈"). */
  backLabel?: string;
  /** 설정 시 /api/voto-gallery 대신 이 URL 에서 사진을 불러온다 (선수 병합 갤러리: voto + 함께찍은 홈 사진). 서버가 이미 필터·병합·정렬해서 돌려주므로 클라이언트 재검색은 하지 않는다. */
  photoApi?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [category, setCategory] = useState<VotoCategoryId>(initialCategory);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestKey, setRequestKey] = useState(0);
  const [images, setImages] = useState<VotoImage[]>([]);
  const [sortOrder, setSortOrder] = useState<"latest" | "oldest">("latest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<VotoImage | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const shareToastTimerRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const aggregatedTags = useMemo(() => buildAggregatedTags(images), [images]);
  const filteredImages = useMemo(
    () => filterImagesByQuery(images, searchQuery),
    [images, searchQuery]
  );
  const sortedFilteredImages = useMemo(() => {
    const byName = (a: VotoImage, b: VotoImage) =>
      b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: "base" });
    const arr = [...filteredImages];
    arr.sort((a, b) => {
      if (a.sortTimeMs !== b.sortTimeMs) {
        return sortOrder === "latest" ? b.sortTimeMs - a.sortTimeMs : a.sortTimeMs - b.sortTimeMs;
      }
      return byName(a, b);
    });
    return arr;
  }, [filteredImages, sortOrder]);
  const suggestions = useMemo(
    () => matchingTagsForQuery(aggregatedTags, searchQuery),
    [aggregatedTags, searchQuery]
  );
  const lightboxIndex = useMemo(() => {
    if (!preview) return -1;
    return sortedFilteredImages.findIndex((img) => img.id === preview.id);
  }, [preview, sortedFilteredImages]);

  const showShareToast = useCallback((message: string) => {
    if (shareToastTimerRef.current) {
      window.clearTimeout(shareToastTimerRef.current);
    }
    setShareToast(message);
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareToast(null);
      shareToastTimerRef.current = null;
    }, 2200);
  }, []);

  const copyPhotoShareLink = useCallback(
    async (photoId: string) => {
      const url = buildPhotoDetailPageUrl(photoId);
      const text = buildPhotoShareClipboardText(photoId);

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({ url });
          showShareToast("해당 사진의 공유 링크가 준비되었습니다.");
          return true;
        } catch (err) {
          const name = err instanceof Error ? err.name : "";
          if (name === "AbortError") {
            return false;
          }
        }
      }

      try {
        await navigator.clipboard.writeText(text);
        showShareToast("해당 사진의 공유 링크가 복사되었습니다.");
        return true;
      } catch {
        window.prompt("링크를 복사해 주세요:", url);
        return false;
      }
    },
    [showShareToast]
  );

  const showDropdown =
    dropdownOpen && searchQuery.trim().length >= 1 && suggestions.length > 0;

  const loadCategory = useCallback(async (cat: VotoCategoryId, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const url = photoApi ?? `/api/voto-gallery?category=${encodeURIComponent(cat)}`;
      const res = await fetch(url, {
        cache: "no-store",
        signal,
      });
      const payload = (await res.json()) as VotoImage[] | { error?: string };
      if (!res.ok) {
        const msg =
          typeof (payload as { error?: string }).error === "string"
            ? (payload as { error: string }).error
            : `Request failed (${res.status})`;
        throw new Error(msg);
      }
      setImages(payload as VotoImage[]);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setImages([]);
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [photoApi]);

  useEffect(() => {
    const ac = new AbortController();
    void loadCategory(category, ac.signal);
    return () => ac.abort();
  }, [category, loadCategory]);

  useEffect(() => {
    // /voto, /voto/<category> 경로에서만 pathname 으로 카테고리를 동기화한다.
    // /star/<선수> 같은 다른 경로에서는 initialCategory/initialQuery 를 보존해야 하므로 건너뛴다.
    if (!pathname.startsWith("/voto")) return;
    const fromUrl = categoryFromPathname(pathname);
    setCategory((prev) => (prev === fromUrl ? prev : fromUrl));
  }, [pathname]);

  const selectCategory = useCallback(
    (next: VotoCategoryId) => {
      setCategory(next);
      // 탭을 바꾸면 검색 상태 초기화
      setSearchQuery("");
      setHighlightIndex(-1);
      setDropdownOpen(false);
      const target = getVotoCategoryUrl(next);
      if (pathname !== target) {
        router.replace(target, { scroll: false });
      }
    },
    [pathname, router]
  );

  // 카테고리 탭을 "직접 클릭"했을 때만 검색어를 초기화한다 (selectCategory 안에서 처리).
  // category 변화를 useEffect 로 감지하면 초기 로딩/pathname 동기화 때도 리셋되어
  // /star 선수 페이지의 initialQuery 가 지워지는 문제가 있어 effect 방식은 쓰지 않는다.

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const node = searchWrapRef.current;
      if (!node || node.contains(e.target as Node)) return;
      setDropdownOpen(false);
      setHighlightIndex(-1);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const applySuggestion = useCallback((tag: AggregatedSearchTag) => {
    setSearchQuery(tag.display);
    setDropdownOpen(false);
    setHighlightIndex(-1);
    inputRef.current?.focus();
  }, []);

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown && e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightIndex(0);
      return;
    }
    if (!showDropdown) {
      if (e.key === "Escape") setDropdownOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (highlightIndex >= 0 && highlightIndex < suggestions.length) {
        e.preventDefault();
        applySuggestion(suggestions[highlightIndex]);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDropdownOpen(false);
      setHighlightIndex(-1);
    }
  };

  useEffect(() => {
    if (highlightIndex >= suggestions.length) {
      setHighlightIndex(suggestions.length > 0 ? suggestions.length - 1 : -1);
    }
  }, [highlightIndex, suggestions.length]);

  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current) {
        window.clearTimeout(shareToastTimerRef.current);
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0c0c0e] text-zinc-100">
      <SiteNav />
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0c0c0e]/95 backdrop-blur-md sm:top-12">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={backHref}
              className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500 transition hover:text-zinc-300"
            >
              ← {backLabel}
            </Link>
            <div className="h-4 w-px bg-white/15" aria-hidden />
            <div className="flex flex-col">
              <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                {title ?? "배구사진"}
              </h1>
              {subtitle ? (
                <span className="text-xs text-zinc-400">{subtitle}</span>
              ) : null}
            </div>
          </div>
          {hideChrome ? null : (
          <nav className="flex flex-wrap gap-2" aria-label="카테고리">
            {VOTO_CATEGORIES.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectCategory(tab.id)}
                className={`min-h-9 touch-manipulation rounded-full border px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  category === tab.id
                    ? "border-amber-400/80 bg-amber-400/15 text-amber-100"
                    : "border-white/15 bg-white/5 text-zinc-300 hover:border-white/25 hover:bg-white/10"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
          )}
          {hideChrome ? null : (
            <button
              type="button"
              onClick={() => {
                setRequestKey((k) => k + 1);
                setRequestOpen(true);
              }}
              className="inline-flex min-h-9 shrink-0 touch-manipulation items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-400/15 px-3.5 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-400/25 sm:text-sm"
            >
              {(process.env.NEXT_PUBLIC_REQUESTS_OPEN ?? "true").toLowerCase() !== "false"
                ? "📸 사진 신청"
                : "📸 신청 마감"}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 pb-20 sm:px-6 sm:pb-8">
        <p className="mb-5 text-xs text-amber-200/85">
          데이터 사용량 주의: 원본 이미지를 직접 불러오므로 모바일 데이터 사용량이 늘 수 있어요.
        </p>

        {!loading && !error && images.length > 0 ? (
          <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            {hideChrome ? (
              <div className="flex-1" />
            ) : (
            <div ref={searchWrapRef} className="relative z-30 max-w-xl flex-1">
              <label htmlFor="voto-search" className="mb-1.5 block text-xs font-medium text-zinc-500">
                태그 · 파일명 검색
              </label>
              <input
                ref={inputRef}
                id="voto-search"
                type="search"
                autoComplete="off"
                value={searchQuery}
                onChange={(ev) => {
                  const v = ev.target.value;
                  setSearchQuery(v);
                  const next = matchingTagsForQuery(aggregatedTags, v);
                  setDropdownOpen(v.trim().length >= 1);
                  setHighlightIndex(v.trim().length >= 1 && next.length > 0 ? 0 : -1);
                }}
                onFocus={() => {
                  const next = matchingTagsForQuery(aggregatedTags, searchQuery);
                  if (searchQuery.trim().length >= 1 && next.length > 0) {
                    setDropdownOpen(true);
                    setHighlightIndex(0);
                  }
                }}
                onKeyDown={onSearchKeyDown}
                placeholder="태그·선수명·파일명 일부 입력…"
                className="w-full rounded-lg border border-white/15 bg-zinc-900/90 px-3 py-2.5 text-sm text-white outline-none ring-amber-400/0 placeholder:text-zinc-600 focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/25"
                role="combobox"
                aria-expanded={showDropdown}
                aria-controls="voto-search-suggestions"
                aria-autocomplete="list"
              />
              {showDropdown ? (
                <ul
                  id="voto-search-suggestions"
                  role="listbox"
                  className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-lg border border-white/15 bg-zinc-900 py-1 shadow-xl"
                >
                  {suggestions.map((tag, idx) => (
                    <li key={tag.normalized} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={idx === highlightIndex}
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition ${
                          idx === highlightIndex
                            ? "bg-amber-400/15 text-amber-50"
                            : "text-zinc-200 hover:bg-white/5"
                        }`}
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          applySuggestion(tag);
                        }}
                        onMouseEnter={() => setHighlightIndex(idx)}
                      >
                        <span className="min-w-0 truncate font-medium">{tag.display}</span>
                        <span className="shrink-0 tabular-nums text-zinc-500">({tag.count})</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {searchQuery.trim().length >= 1 && !loading && suggestions.length === 0 ? (
                <p className="mt-2 text-xs text-zinc-500">
                  일치하는 태그·토큰이 없습니다. 파일명·설명으로는 아래 그리드가 필터됩니다.
                </p>
              ) : null}
            </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSortOrder("latest")}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  sortOrder === "latest"
                    ? "border-amber-400/80 bg-amber-400/15 text-amber-100"
                    : "border-white/15 bg-white/5 text-zinc-300 hover:border-white/25 hover:bg-white/10"
                }`}
                aria-pressed={sortOrder === "latest"}
              >
                최신순 ↓
              </button>
              <button
                type="button"
                onClick={() => setSortOrder("oldest")}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  sortOrder === "oldest"
                    ? "border-amber-400/80 bg-amber-400/15 text-amber-100"
                    : "border-white/15 bg-white/5 text-zinc-300 hover:border-white/25 hover:bg-white/10"
                }`}
                aria-pressed={sortOrder === "oldest"}
              >
                오래된순 ↑
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <p className="text-sm text-zinc-500">불러오는 중…</p>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
            <p className="mt-2 text-xs text-rose-200/80">
              Vercel / 로컬 환경에 각 카테고리 폴더 ID(`VOTO_DRIVE_FOLDER_*`)와 Drive API 키가 설정돼 있는지 확인해 주세요.
            </p>
          </div>
        ) : images.length === 0 ? (
          <p className="text-sm text-zinc-500">이 폴더에 표시할 이미지가 없습니다.</p>
        ) : (
          <>
            {searchQuery.trim().length > 0 ? (
              <p className="mb-3 text-xs text-zinc-500">
                {sortedFilteredImages.length}장 표시 (전체 {images.length}장)
              </p>
            ) : null}
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4">
              {sortedFilteredImages.map((img) => (
                <li key={img.id}>
                  <button
                    type="button"
                    onClick={() => setPreview(img)}
                    className="relative block w-full overflow-hidden rounded-lg border border-white/10 bg-zinc-900 outline-none ring-amber-400/0 transition hover:border-amber-400/40 focus-visible:ring-2 aspect-[2/3]"
                  >
                    <Image
                      src={img.thumbSrc}
                      alt={buildMatchPhotoAltFromFilename(img.name)}
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      className="object-cover"
                      placeholder="blur"
                      blurDataURL={BLUR_PLACEHOLDER}
                    />
                  </button>
                </li>
              ))}
            </ul>
            {sortedFilteredImages.length === 0 ? (
              <p className="mt-4 text-center text-sm text-zinc-500">검색 결과가 없습니다.</p>
            ) : null}
          </>
        )}
      </main>

      {preview ? (
        <Lightbox
          open={lightboxIndex >= 0}
          close={() => setPreview(null)}
          index={lightboxIndex >= 0 ? lightboxIndex : 0}
          on={{ view: ({ index }) => setPreview(sortedFilteredImages[index] ?? null) }}
          plugins={[Zoom]}
          zoom={{ maxZoomPixelRatio: 3, zoomInMultiplier: 2 }}
          slides={sortedFilteredImages.map((img) => ({
            src: img.fullSrc,
            alt: img.name,
            width: img.width,
            height: img.height,
            infoTitle: img.infoTitle,
            tags: img.smartTags,
            downloadUrl: img.downloadUrl,
            id: img.id,
          }))}
          styles={{
            container: { backgroundColor: "rgba(0, 0, 0, 0.92)" },
            button: { color: "#ffffff", filter: "drop-shadow(0 1px 4px rgba(0,0,0,0.5))" },
          }}
          render={{
            slide: ({ slide }) => {
              const currentImage = sortedFilteredImages[lightboxIndex];
              const tags = (slide as { tags?: string[] }).tags ?? [];
              return (
                <div className="relative h-full w-full">
                  <Image
                    src={slide.src}
                    alt={buildMatchPhotoAltFromFilename(slide.alt || "김다인 경기 사진")}
                    fill
                    unoptimized
                    className="object-contain"
                    sizes="(max-width: 768px) 100vw, (max-width: 1280px) min(92vw, 960px), 960px"
                    priority
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex max-h-[min(48vh,22rem)] flex-col justify-end">
                    <div className="pointer-events-auto shrink-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
                      <div className="flex w-full flex-col gap-2 md:flex-row md:items-end md:justify-between">
                        <div className="min-w-0 flex-1 text-left">
                          <p className="truncate text-sm font-semibold text-white">
                            {(slide as { infoTitle?: string }).infoTitle || slide.alt || currentImage?.name}
                          </p>
                          {tags.length > 0 ? (
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="max-w-full truncate rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 md:w-auto">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              if (!currentImage) return;
                              void copyPhotoShareLink(currentImage.id);
                            }}
                            className="rounded-full bg-black/60 px-3 py-1.5 text-xs text-white transition hover:bg-black/75"
                            aria-label="이 사진 공유 링크 복사"
                          >
                            <Share2 className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                            Share
                          </button>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              const url = (slide as { downloadUrl?: string }).downloadUrl;
                              if (!url) return;
                              trackGaEvent("photo_download", {
                                location: "voto_lightbox",
                                photo_id: (slide as { id?: string }).id ?? "",
                              });
                              triggerPhotoDownload(url, {
                                restorePhotoId: currentImage?.id,
                              });
                            }}
                            className="rounded-full bg-black/60 px-3 py-1.5 text-xs text-white transition hover:bg-black/75"
                          >
                            ↓ Download
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            },
          }}
        />
      ) : null}
      {shareToast ? (
        <p className="pointer-events-none fixed bottom-20 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-black/80 px-3 py-1.5 text-xs text-white sm:bottom-5">
          {shareToast}
        </p>
      ) : null}
      <PhotoRequestModal key={requestKey} open={requestOpen} onClose={() => setRequestOpen(false)} />
    </div>
  );
}
