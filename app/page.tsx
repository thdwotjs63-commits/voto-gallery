"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Camera,
  ChevronDown,
  Heart,
  Instagram,
  LayoutGrid,
  Link2,
  Share2,
  StretchHorizontal,
  Twitter,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { SeasonOpeningBanner } from "@/components/season-opening-banner";
import { DebutAnniversaryBanner } from "@/components/debut-anniversary-banner";
import { Recap2026Banner, Recap2026Popup } from "@/components/recap-2026-promo";
import { GalleryChangelog } from "@/components/gallery-changelog";
import { SiteNav } from "@/components/site-nav";
import {
  PhotoGridThumbnail,
  PHOTO_GRID_THUMB_SIZES_COMPACT,
} from "@/components/photo-grid";
import { PhotoDetailModal } from "@/components/photo-detail-modal";
import { isSupabaseConfigured, supabase } from "@/lib/supabase-client";
import { driveLh3FullDisplayUrl, type DriveImage } from "@/lib/drive-gallery-data";
import { fetchPhotoLikeCounts, normalizePhotoLikeId } from "@/lib/photo-likes";
import { trackGaEvent } from "@/lib/analytics";
import {
  buildPhotoDetailPageUrl,
  buildPhotoShareClipboardText,
} from "@/lib/photo-share";
import { triggerPhotoDownload, LIGHTBOX_RESTORE_PHOTO_ID_KEY } from "@/lib/photo-download";
import {
  parseGalleryDateKeyParam,
  resolveGalleryFolderForDateKey,
} from "@/lib/gallery-date-link";
import {
  getHyundaiStreak,
  getNextDaeinMatch,
  getWeeklyMatches,
  type Match as ScheduleMatch,
} from "@/lib/schedule-data";
import { buildMatchPhotoAltFromFilename } from "@/lib/image-alt";
import { SITE_URL, buildPublicPageUrl } from "@/lib/seo-metadata";
import {
  getHeroGamesCount,
  getHeroSetSuccessCount,
  isSeasonRecord,
  type PlayerRecord,
} from "@/lib/records-data";

/** 트윗 작성창에 넣을 갤러리 제목 */
const GALLERY_SHARE_TITLE = "voto gallery — Captured Moments of Kim Da-in";

/** Google Drive voto gallery 루트 (selfie 하위 폴더 제외한 사진 수와 동일 기준) */
const VOTO_GALLERY_DRIVE_FOLDER_URL =
  "https://drive.google.com/drive/folders/1OaG_nMXgFZtIjeiVb4QXxUi4uqWVuPDO";

/** 홈 배너 — 국제대회 랭킹 계산기 (당분간 false) */
const SHOW_RANKING_CALCULATOR_BANNER = false;

const FILTER_PILL_BASE =
  "min-h-11 shrink-0 rounded-full border border-[#00287A] px-3.5 py-2 text-xs font-medium transition-all duration-200 ease-in-out hover:-translate-y-0.5 hover:opacity-90";
const FILTER_PILL_ACTIVE = "bg-[#00287A] text-white";
const FILTER_PILL_INACTIVE = "bg-white text-[#00287A]";
const FILTER_SECTION_LABEL =
  "text-[11px] font-semibold uppercase tracking-wider text-[#00287A]/80";
const FILTER_DROPDOWN_TRIGGER =
  "flex min-h-11 w-full items-center justify-between gap-2 rounded-full border border-[#00287A] px-3.5 py-2 text-xs font-medium transition-all duration-200 ease-in-out hover:-translate-y-0.5 hover:opacity-90";
const FILTER_DROPDOWN_TRIGGER_ACTIVE = "!bg-[#00287A] !text-white";
const FILTER_DROPDOWN_TRIGGER_INACTIVE = "!bg-white !text-[#00287A]";
const FILTER_DROPDOWN_MENU =
  "max-h-[min(18rem,calc(100dvh-24px))] overflow-auto rounded-2xl border border-[#00287A]/25 bg-white/95 p-2 shadow-[0_18px_38px_rgba(0,40,122,0.18)] backdrop-blur-[10px]";

function formatScheduleMD(date: string): string {
  const parts = date.split("-");
  if (parts.length < 3) return date;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function formatMatchDate(d: string) {
  const dt = new Date(d + "T00:00:00");
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  return `${dt.getMonth() + 1}월 ${dt.getDate()}일 (${days[dt.getDay()]})`;
}

function formatMatchWeekdayShort(d: string) {
  const dt = new Date(`${d}T12:00:00+09:00`);
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} (${days[dt.getUTCDay()]})`;
}

function hyundaiMatchLabel(m: { teamA: string; teamB: string }): string {
  if ((m.teamA ?? "").includes("현대건설")) return `현대건설 vs ${m.teamB}`;
  if ((m.teamB ?? "").includes("현대건설")) return `현대건설 vs ${m.teamA}`;
  return `${m.teamA} vs ${m.teamB}`;
}

function matchHasFinalScore(m: ScheduleMatch): boolean {
  const a = Number(m.scoreA);
  const b = Number(m.scoreB);
  return Number.isFinite(a) && Number.isFinite(b) && !(a === 0 && b === 0);
}

declare global {
  interface Window {
    enableVotoAdminBypass?: () => void;
    disableVotoAdminBypass?: () => void;
    votoAdminBypassStatus?: () => boolean;
  }
}

type GuestbookEntry = {
  id: number;
  nickname: string;
  content: string;
  created_at: string;
  parent_id: number | null;
  is_admin: boolean;
};

type DropdownOption = {
  value: string;
  label: string;
  sortKey?: number;
};

type DropdownGroup = {
  label: string;
  options: DropdownOption[];
};

function getDateYearGroups(dateOptions: DropdownOption[]): DropdownGroup[] {
  const map = new Map<string, DropdownOption[]>();

  for (const option of dateOptions) {
    const year = option.label.slice(0, 4).match(/^\d{4}$/)
      ? option.label.slice(0, 4)
      : "기타";
    if (!map.has(year)) map.set(year, []);
    map.get(year)?.push(option);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => {
      if (a === "기타") return 1;
      if (b === "기타") return -1;
      return b.localeCompare(a);
    })
    .map(([label, options]) => ({
      label,
      options: [...options].sort((a, b) => (b.sortKey ?? 0) - (a.sortKey ?? 0)),
    }));
}

function matchesImageSelections(
  image: DriveImage,
  selections: {
    date: string;
    location: string;
    moment: string;
    with: string;
  },
  ignore?: {
    date?: boolean;
    location?: boolean;
    moment?: boolean;
    with?: boolean;
  }
) {
  if (
    !ignore?.date &&
    selections.date !== "all" &&
    image.folderName !== selections.date
  ) {
    return false;
  }
  if (
    !ignore?.location &&
    selections.location !== "all" &&
    image.locationTag !== selections.location
  ) {
    return false;
  }
  if (
    !ignore?.moment &&
    selections.moment !== "all" &&
    image.momentTag !== selections.moment
  ) {
    return false;
  }
  if (
    !ignore?.with &&
    selections.with !== "all" &&
    !image.withTags.includes(selections.with)
  ) {
    return false;
  }
  return true;
}

function FilterDropdown({
  label,
  selected,
  options,
  onSelect,
  groups,
  allLabel = "all",
  className = "",
  showOptionCounts = false,
  showZeroOptionCounts = false,
  optionCounts,
}: {
  label: string;
  selected: string;
  options: DropdownOption[];
  onSelect: (value: string) => void;
  groups?: DropdownGroup[];
  allLabel?: string;
  className?: string;
  showOptionCounts?: boolean;
  showZeroOptionCounts?: boolean;
  optionCounts?: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuPortalRef = useRef<HTMLDivElement | null>(null);
  const [menuBox, setMenuBox] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const maxHeight = Math.max(
      160,
      Math.min(window.innerHeight - rect.bottom - margin * 2, 18 * 16)
    );
    setMenuBox({
      top: rect.bottom + margin,
      left: rect.left,
      width: rect.width,
      maxHeight,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuBox(null);
      return undefined;
    }
    updateMenuPosition();
    window.addEventListener("scroll", updateMenuPosition, true);
    window.addEventListener("resize", updateMenuPosition);
    return () => {
      window.removeEventListener("scroll", updateMenuPosition, true);
      window.removeEventListener("resize", updateMenuPosition);
    };
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || menuPortalRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const selectedOption = options.find((option) => option.value === selected);
  const display = selected === "all" ? allLabel : selectedOption?.label ?? selected;
  const isAllSelected = selected === "all";

  const countFor = (value: string) =>
    showOptionCounts && optionCounts ? (optionCounts[value] ?? 0) : null;

  const menuContent =
    open && menuBox ? (
      <motion.div
        ref={menuPortalRef}
        key={`${label}-menu-portal`}
        role="listbox"
        aria-label={`${label} options`}
        initial={{ opacity: 0, y: 6, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.16, ease: "easeInOut" }}
        className={`${FILTER_DROPDOWN_MENU} fixed z-[200]`}
        style={{
          top: menuBox.top,
          left: menuBox.left,
          width: menuBox.width,
          maxHeight: menuBox.maxHeight,
        }}
      >
        <button
          type="button"
          onClick={() => {
            onSelect("all");
            setOpen(false);
          }}
          className={`mb-1 flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm transition ${
            selected === "all"
              ? "bg-[#00287A] text-white"
              : "text-[#00287A] hover:bg-[#00287A]/10"
          }`}
        >
          <span className="min-w-0 flex-1 truncate">{allLabel}</span>
        </button>

        {groups && groups.length > 0
          ? groups.map((group) => (
              <div key={`${label}-${group.label}`} className="mb-1">
                <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-[#00287A]/70">
                  {group.label}
                </p>
                {group.options.map((option) => {
                  const n = countFor(option.value);
                  return (
                    <button
                      key={`${label}-${option.value}`}
                      type="button"
                      onClick={() => {
                        onSelect(option.value);
                        setOpen(false);
                      }}
                      className={`mb-1 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-3 text-left text-sm transition ${
                        selected === option.value
                          ? "bg-[#00287A] text-white"
                          : "text-[#00287A] hover:bg-[#00287A]/10"
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      {n !== null && (showZeroOptionCounts || n > 0) ? (
                        <span
                          className={`shrink-0 pl-2 text-right text-[11px] tabular-nums ${
                            selected === option.value ? "text-white/70" : "text-zinc-400"
                          }`}
                        >
                          ({n})
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          : options.map((option) => {
              const n = countFor(option.value);
              return (
                <button
                  key={`${label}-${option.value}`}
                  type="button"
                  onClick={() => {
                    onSelect(option.value);
                    setOpen(false);
                  }}
                  className={`mb-1 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-3 text-left text-sm transition ${
                    selected === option.value
                      ? "bg-[#00287A] text-white"
                      : "text-[#00287A] hover:bg-[#00287A]/10"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {n !== null && (showZeroOptionCounts || n > 0) ? (
                    <span
                      className={`shrink-0 pl-2 text-right text-[11px] tabular-nums ${
                        selected === option.value ? "text-white/70" : "text-zinc-400"
                      }`}
                    >
                      ({n})
                    </span>
                  ) : null}
                </button>
              );
            })}
      </motion.div>
    ) : null;

  return (
    <div ref={wrapRef} className={`relative z-[60] ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onTouchStart={(e) => {
          e.stopPropagation();
        }}
        className={`${FILTER_DROPDOWN_TRIGGER} touch-manipulation ${
          isAllSelected
            ? FILTER_DROPDOWN_TRIGGER_INACTIVE
            : FILTER_DROPDOWN_TRIGGER_ACTIVE
        }`}
        aria-expanded={open}
      >
        <span className="min-w-0 flex-1 truncate text-left">
          <span
            className={`mr-1 text-[10px] uppercase ${
              isAllSelected ? "text-[#00287A]/75" : "text-white/75"
            }`}
          >
            {label}
          </span>
          <span className={isAllSelected ? "text-[#00287A]" : "text-white"}>
            {display}
          </span>
        </span>
        <ChevronDown
          className={`pointer-events-none h-4 w-4 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        />
      </button>

      {typeof document !== "undefined" && open && menuBox
        ? createPortal(menuContent, document.body)
        : null}
    </div>
  );
}

const BANNED_WORDS = ["씨발", "병신", "개새끼", "지랄", "fuck", "shit", "bitch"];
const CONTENT_MAX_LENGTH = 180;
const NICKNAME_MAX_LENGTH = 24;

const GALLERY_PAGE_SIZE = 12;
const GRID_INITIAL_LOAD = 50;
const GRID_PAGE_SIZE = 24;
const GRID_MIN_VISIBLE_COUNT = 20;

const THUMB_BLUR_DATA_URL =
  "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAiIGhlaWdodD0iMTAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjEwIiBoZWlnaHQ9IjEwIiBmaWxsPSIjZTBlMGUwIi8+PC9zdmc+";

/** 피드 전용: Vercel 최적화 없이(lh3, unoptimized) 그리드 썸네일보다 큰 미리보기. */
function feedListImageUrl(image: DriveImage): string {
  return `https://lh3.googleusercontent.com/d/${image.id}=w1400`;
}

const FEED_SCROLL_POLL_MS = 50;
const FEED_SCROLL_MAX_MS = 2000;
const QUERY_DATE = "date";
const QUERY_DATE_KEY = "dateKey";
const QUERY_PLACE = "place";
const QUERY_MOMENT = "moment";
const QUERY_WITH = "with";
const QUERY_SORT = "sort";
const QUERY_PHOTO = "photo";
const QUERY_VIEW = "view";
const SCROLL_RESTORE_PHOTO_KEY = "voto_restore_photo_id";
const SCROLL_RESTORE_Y_KEY = "voto_restore_scroll_y";
const SCROLL_RESTORE_VIEW_KEY = "voto_restore_view_mode";
const SCROLL_RESTORE_GRID_VISIBLE_KEY = "voto_restore_grid_visible";
const SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY = LIGHTBOX_RESTORE_PHOTO_ID_KEY;

const PERSON_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "김다인",
  alternateName: "Kim Dain",
  url: SITE_URL,
  sameAs: ["https://www.instagram.com/voto_v3?igsh=NDZrcGhndXQybzNm&utm_source=qr"],
  image: `${SITE_URL}/og-default.jpg`,
  description:
    "현대건설 힐스테이트 No.3 세터 김다인 선수의 고화질 경기 사진, 팬 갤러리 및 소통 공간입니다.",
};

const IMAGE_GALLERY_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "ImageGallery",
  name: "DAENI.KR",
  url: SITE_URL,
  description:
    "현대건설 힐스테이트 No.3 세터 김다인 선수의 고화질 경기 사진, 팬 갤러리 및 소통 공간입니다.",
};

function scrollToPhoto(photoDriveId: string) {
  const el = document.getElementById(`photo-${photoDriveId}`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
}

function GalleryFeedScrollOrchestrator({
  scrollSession,
  scrollTargetRef,
  onScrollPriorityClear,
}: {
  scrollSession: number;
  scrollTargetRef: MutableRefObject<string | null>;
  onScrollPriorityClear: () => void;
}) {
  const onClearRef = useRef(onScrollPriorityClear);
  onClearRef.current = onScrollPriorityClear;

  useEffect(() => {
    const rawId = scrollTargetRef.current;
    if (!rawId) return;

    let finished = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const htmlEl = document.documentElement;
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = htmlEl.style.overflow;
    let elapsed = 0;
    let lockActive = false;

    const blockWheel: EventListener = (event) => {
      event.preventDefault();
    };

    const releaseScrollLock = () => {
      if (!lockActive) return;
      lockActive = false;
      document.body.style.overflow = previousBodyOverflow;
      htmlEl.style.overflow = previousHtmlOverflow;
      window.removeEventListener("wheel", blockWheel);
    };

    const applyScrollLock = () => {
      if (lockActive) return;
      lockActive = true;
      document.body.style.overflow = "hidden";
      htmlEl.style.overflow = "hidden";
      window.addEventListener("wheel", blockWheel, { passive: false });
    };

    const complete = () => {
      if (finished) return;
      finished = true;
      if (intervalId !== undefined) {
        clearInterval(intervalId);
        intervalId = undefined;
      }
      scrollTargetRef.current = null;
      onClearRef.current();
      releaseScrollLock();
    };

    applyScrollLock();

    const tryScrollToTarget = () => {
      if (finished) return true;
      const id = scrollTargetRef.current;
      if (!id) {
        complete();
        return true;
      }
      const el = document.getElementById(`photo-${id}`);
      if (el) {
        scrollToPhoto(id);
        complete();
        return true;
      }
      return false;
    };

    if (tryScrollToTarget()) {
      return () => {
        finished = true;
        if (intervalId !== undefined) clearInterval(intervalId);
        releaseScrollLock();
      };
    }

    intervalId = setInterval(() => {
      if (finished) return;
      if (tryScrollToTarget()) return;
      elapsed += FEED_SCROLL_POLL_MS;
      if (elapsed >= FEED_SCROLL_MAX_MS) {
        complete();
      }
    }, FEED_SCROLL_POLL_MS);

    return () => {
      finished = true;
      if (intervalId !== undefined) clearInterval(intervalId);
      releaseScrollLock();
    };
  }, [scrollSession, scrollTargetRef]);

  return null;
}

export default function Home() {
  const router = useRouter();
  const pathname = usePathname();
  const [images, setImages] = useState<DriveImage[]>([]);
  const [likesByPhoto, setLikesByPhoto] = useState<Record<string, number>>({});
  const [likingByPhoto, setLikingByPhoto] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroSetSuccessCount, setHeroSetSuccessCount] = useState<number | null>(null);
  const [heroGamesCount, setHeroGamesCount] = useState<number | null>(null);
  const [scheduleMatches, setScheduleMatches] = useState<ScheduleMatch[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  // 베스트픽 등에서 "이 사진을 열어라"를 예약 — 필터 리셋 후 배열이 갱신되면 연다.
  const [pendingOpenPhotoId, setPendingOpenPhotoId] = useState<string | null>(null);
  const [photoDetailModalImage, setPhotoDetailModalImage] = useState<DriveImage | null>(
    null
  );
  const [selectedDateTag, setSelectedDateTag] = useState("all");
  const [selectedLocationTag, setSelectedLocationTag] = useState("all");
  const [selectedMomentTag, setSelectedMomentTag] = useState("all");
  const [selectedWithTag, setSelectedWithTag] = useState("all");
  const [sortOrder, setSortOrder] = useState<"latest" | "oldest" | "popular">(
    "latest"
  );
  const [showStickyHeader, setShowStickyHeader] = useState(false);
  const [guestbookEntries, setGuestbookEntries] = useState<GuestbookEntry[]>([]);
  const [guestNickname, setGuestNickname] = useState("");
  const [guestContent, setGuestContent] = useState("");
  const [guestSubmitting, setGuestSubmitting] = useState(false);
  const [guestbookError, setGuestbookError] = useState<string | null>(null);
  const [guestAdminPassword, setGuestAdminPassword] = useState("");
  const [activeReplyParentId, setActiveReplyParentId] = useState<number | null>(null);
  const [replyDraftByParent, setReplyDraftByParent] = useState<
    Record<number, { nickname: string; content: string; adminPassword: string }>
  >({});
  const [replySubmittingByParent, setReplySubmittingByParent] = useState<
    Record<number, boolean>
  >({});
  const likesRef = useRef<Record<string, number>>({});
  const lastLikeClickAtRef = useRef<Record<string, number>>({});
  const galleryRef = useRef<HTMLDivElement | null>(null);
  const galleryBrowseRef = useRef<HTMLDivElement | null>(null);
  const sortAnchorMobileRef = useRef<HTMLDivElement | null>(null);
  const sortAnchorDesktopRef = useRef<HTMLDivElement | null>(null);
  const [heroScrollY, setHeroScrollY] = useState(0);
  const [heroVisible, setHeroVisible] = useState(false);
  const lastScrollYRef = useRef(0);
  const lastGuestSubmitRef = useRef<{ content: string; at: number } | null>(null);
  const [visibleCount, setVisibleCount] = useState(GALLERY_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const gridListRef = useRef<HTMLElement | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "feed">("grid");
  const viewModeRef = useRef(viewMode);
  const visibleCountRef = useRef(visibleCount);
  const [guestbookModalOpen, setGuestbookModalOpen] = useState(false);
  const feedScrollTargetIdRef = useRef<string | null>(null);
  const [feedScrollSession, setFeedScrollSession] = useState(0);
  const [feedScrollPriorityId, setFeedScrollPriorityId] = useState<string | null>(
    null
  );
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [urlQueryString, setUrlQueryString] = useState(() =>
    typeof window !== "undefined" ? window.location.search : ""
  );
  const shareToastTimerRef = useRef<number | null>(null);
  const shareWrapRef = useRef<HTMLDivElement | null>(null);
  const photoParamHandledRef = useRef<string | null>(null);
  const pendingGalleryBrowseScrollRef = useRef(false);
  const pendingRecordDateKeyRef = useRef<number | null>(null);
  const didHydrateFiltersFromUrlRef = useRef(false);
  const didRestoreScrollFromSessionRef = useRef(false);
  const skipNextUrlHydrationRef = useRef(false);
  const lastDateLocationSelectionRef = useRef<{ date: string; location: string } | null>(null);
  const lightboxIndexRef = useRef(lightboxIndex);
  const lightboxOpenPhotoIdRef = useRef<string | null>(null);
  const sortedFilteredImagesRef = useRef<DriveImage[]>([]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    lightboxIndexRef.current = lightboxIndex;
  }, [lightboxIndex]);

  useEffect(() => {
    visibleCountRef.current = visibleCount;
  }, [visibleCount]);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        const response = await fetch("/api/drive-gallery");
        const payload = (await response.json()) as
          | DriveImage[]
          | { error?: string };

        if (!response.ok) {
          const message =
            typeof (payload as { error?: string }).error === "string"
              ? (payload as { error: string }).error
              : `Gallery request failed (${response.status})`;
          throw new Error(message);
        }

        const driveImages = payload as DriveImage[];
        if (mounted) {
          setImages(driveImages);
        }
      } catch (err) {
        if (mounted) {
          const message =
            err instanceof Error ? err.message : "Failed to load images.";
          setError(message);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    fetch("/api/records")
      .then((res) => res.json())
      .then((data) => {
        if (!mounted) return;
        const sheets = Array.isArray(data?.sheets) ? data.sheets : [];
        const latestSheet = sheets[0] as { name?: string; records?: PlayerRecord[] } | undefined;
        const latestSheetName = typeof latestSheet?.name === "string" ? latestSheet.name : "";
        const latestSheetRecords = (Array.isArray(latestSheet?.records) ? latestSheet.records : [])
          .filter(isSeasonRecord);
        const careerRecords = sheets
          .flatMap((sheet: { records?: PlayerRecord[] }) =>
            Array.isArray(sheet?.records) ? sheet.records : []
          )
          .filter(isSeasonRecord);
        // 2026-27+: KOVO 앵커(8449/207) + 최신 시즌 경기별 합. 그 이전 시트면 기존 누적 열/합산.
        setHeroSetSuccessCount(getHeroSetSuccessCount(latestSheetName, latestSheetRecords));
        setHeroGamesCount(
          getHeroGamesCount(latestSheetName, latestSheetRecords, careerRecords)
        );
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    fetch("/api/schedule")
      .then((res) => res.json())
      .then((data) => {
        if (!mounted) return;
        if (Array.isArray(data)) setScheduleMatches(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const setAdminBypass = (enabled: boolean) => {
      if (enabled) {
        window.localStorage.setItem("is_admin", "true");
      } else {
        window.localStorage.removeItem("is_admin");
      }
    };

    window.enableVotoAdminBypass = () => setAdminBypass(true);
    window.disableVotoAdminBypass = () => setAdminBypass(false);
    window.votoAdminBypassStatus = () =>
      window.localStorage.getItem("is_admin") === "true";

    const isAdminBypass = window.localStorage.getItem("is_admin") === "true";
    if (isAdminBypass) {
      return () => {
        delete window.enableVotoAdminBypass;
        delete window.disableVotoAdminBypass;
        delete window.votoAdminBypassStatus;
      };
    }

    const storageKey = "voto_visitor_session_id";
    let sessionId = window.localStorage.getItem(storageKey);
    if (!sessionId) {
      sessionId = window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
      window.localStorage.setItem(storageKey, sessionId);
    }

    void fetch("/api/visitors/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
      keepalive: true,
    }).catch(() => {
      // Swallow tracking errors; this should never block rendering.
    });

    return () => {
      delete window.enableVotoAdminBypass;
      delete window.disableVotoAdminBypass;
      delete window.votoAdminBypassStatus;
    };
  }, []);

  useEffect(() => {
    setHeroVisible(true);

    const onScroll = () => {
      const currentY = window.scrollY;
      const previousY = lastScrollYRef.current;

      setHeroScrollY(currentY);

      if (currentY < 80) {
        setShowStickyHeader(false);
      } else if (currentY > previousY) {
        setShowStickyHeader(false);
      } else {
        setShowStickyHeader(true);
      }

      lastScrollYRef.current = currentY;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    likesRef.current = likesByPhoto;
  }, [likesByPhoto]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromLocation = () => {
      setUrlQueryString(window.location.search);
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [pathname]);

  const parsedUrlParams = useMemo(
    () => new URLSearchParams(urlQueryString.replace(/^\?/, "")),
    [urlQueryString]
  );
  const urlDate = (parsedUrlParams.get(QUERY_DATE) ?? "all").trim() || "all";
  const urlPlace =
    (parsedUrlParams.get(QUERY_PLACE) ?? parsedUrlParams.get("location") ?? "all").trim() ||
    "all";
  const urlMoment = (parsedUrlParams.get(QUERY_MOMENT) ?? "all").trim() || "all";
  const urlWith = (parsedUrlParams.get(QUERY_WITH) ?? "all").trim() || "all";
  const rawUrlSort = (parsedUrlParams.get(QUERY_SORT) ?? "latest").trim();
  const urlSort: "latest" | "oldest" | "popular" =
    rawUrlSort === "oldest" || rawUrlSort === "popular" ? rawUrlSort : "latest";
  const rawUrlView = (parsedUrlParams.get(QUERY_VIEW) ?? "").trim().toLowerCase();
  const urlViewMode: "grid" | "feed" = rawUrlView === "feed" ? "feed" : "grid";
  const urlDateKeyRaw = (parsedUrlParams.get(QUERY_DATE_KEY) ?? "").trim();

  useEffect(() => {
    if (!urlDateKeyRaw) return;
    const dateKey = parseGalleryDateKeyParam(urlDateKeyRaw);
    if (dateKey != null) pendingRecordDateKeyRef.current = dateKey;
  }, [urlDateKeyRaw]);

  useEffect(() => {
    if (skipNextUrlHydrationRef.current) {
      skipNextUrlHydrationRef.current = false;
      return;
    }

    let dateToSet = urlDate;
    const dateKeyToResolve =
      pendingRecordDateKeyRef.current ??
      (urlDateKeyRaw ? parseGalleryDateKeyParam(urlDateKeyRaw) : null);

    if (dateToSet === "all" && dateKeyToResolve != null && images.length > 0) {
      const folder = resolveGalleryFolderForDateKey(images, dateKeyToResolve);
      if (folder) {
        dateToSet = folder;
        pendingRecordDateKeyRef.current = null;
        pendingGalleryBrowseScrollRef.current = true;
      } else {
        pendingRecordDateKeyRef.current = null;
      }
    }

    setSelectedDateTag((prev) => (prev === dateToSet ? prev : dateToSet));
    setSelectedLocationTag((prev) => (prev === urlPlace ? prev : urlPlace));
    setSelectedMomentTag((prev) => (prev === urlMoment ? prev : urlMoment));
    setSelectedWithTag((prev) => (prev === urlWith ? prev : urlWith));
    setSortOrder((prev) => (prev === urlSort ? prev : urlSort));
    setViewMode((prev) => (prev === urlViewMode ? prev : urlViewMode));
    didHydrateFiltersFromUrlRef.current = true;
  }, [urlDate, urlDateKeyRaw, urlMoment, urlPlace, urlSort, urlViewMode, urlWith, images]);

  const galleryPhotoIdsKey = useMemo(
    () =>
      [...new Set(images.map((image) => normalizePhotoLikeId(image.id)).filter(Boolean))]
        .sort()
        .join("|"),
    [images]
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const photoIds = galleryPhotoIdsKey ? galleryPhotoIdsKey.split("|") : [];
    if (photoIds.length === 0) return;

    let mounted = true;

    const loadLikes = async () => {
      const counts = await fetchPhotoLikeCounts(supabase, photoIds);
      if (!mounted) return;
      setLikesByPhoto(() => {
        const next: Record<string, number> = {};
        for (const id of photoIds) {
          next[id] = counts[id] ?? 0;
        }
        return next;
      });
    };

    void loadLikes();

    return () => {
      mounted = false;
    };
  }, [galleryPhotoIdsKey, isSupabaseConfigured]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let mounted = true;

    const loadGuestbook = async () => {
      const { data, error: guestbookError } = await supabase
        .from("guestbook")
        .select("id,nickname,content,created_at,parent_id,is_admin")
        .order("created_at", { ascending: false })
        .limit(50);

      if (guestbookError) {
        console.error("Failed to load guestbook:", guestbookError.message);
        return;
      }

      if (mounted) {
        setGuestbookEntries((data ?? []) as GuestbookEntry[]);
      }
    };

    loadGuestbook();

    const channel = supabase
      .channel("guestbook-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "guestbook" },
        (payload) => {
          const entry = payload.new as GuestbookEntry;
          setGuestbookEntries((prev) =>
            prev.some((item) => item.id === entry.id) ? prev : [entry, ...prev]
          );
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const threadedGuestbookEntries = useMemo(() => {
    const parents = guestbookEntries.filter((entry) => entry.parent_id == null);
    const repliesByParent = new Map<number, GuestbookEntry[]>();

    for (const entry of guestbookEntries) {
      if (entry.parent_id == null) continue;
      const list = repliesByParent.get(entry.parent_id) ?? [];
      list.push(entry);
      repliesByParent.set(entry.parent_id, list);
    }

    parents.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return parents.map((parent) => ({
      parent,
      replies: (repliesByParent.get(parent.id) ?? []).sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      ),
    }));
  }, [guestbookEntries]);

  const handleGuestbookSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nickname = guestNickname.trim();
    const content = guestContent.trim();
    if (!nickname || !content || guestSubmitting) return;

    setGuestbookError(null);

    const lowered = content.toLowerCase();
    const hasBannedWord = BANNED_WORDS.some((word) => lowered.includes(word));
    const hasUrl = /(https?:\/\/|www\.)/i.test(content);
    const hasRepeatedSpam = /(.)\1{6,}/.test(content);
    const isTooManySameChars = content.replace(/\s/g, "").length > 0 &&
      new Set(content.replace(/\s/g, "")).size <= 2 &&
      content.length > 24;
    const lastSubmit = lastGuestSubmitRef.current;
    const isDuplicateFastSubmit =
      lastSubmit &&
      lastSubmit.content === content &&
      Date.now() - lastSubmit.at < 30_000;

    if (hasBannedWord) {
      setGuestbookError("욕설/비속어가 포함된 메시지는 등록할 수 없습니다.");
      return;
    }
    if (hasUrl || hasRepeatedSpam || isTooManySameChars || isDuplicateFastSubmit) {
      setGuestbookError("스팸으로 의심되는 메시지는 등록할 수 없습니다.");
      return;
    }

    if (!isSupabaseConfigured) {
      setGuestbookError("방명록을 사용하려면 Supabase 환경 변수를 설정해 주세요.");
      return;
    }

    setGuestSubmitting(true);
    try {
      const response = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          content,
          parentId: null,
          adminPassword: guestAdminPassword,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        entry?: GuestbookEntry;
      };
      if (!response.ok || !payload.entry) {
        throw new Error(payload.error || "Failed to submit guestbook");
      }

      const inserted = payload.entry;
      setGuestbookEntries((prev) =>
        prev.some((item) => item.id === inserted.id) ? prev : [inserted, ...prev]
      );
      lastGuestSubmitRef.current = { content, at: Date.now() };
      setGuestNickname("");
      setGuestContent("");
      setGuestAdminPassword("");
    } catch (submitError) {
      console.error("Failed to submit guestbook:", submitError);
      setGuestbookError("메시지 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setGuestSubmitting(false);
    }
  };

  const handleReplySubmit = async (
    parentId: number,
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!isSupabaseConfigured) {
      setGuestbookError("방명록을 사용하려면 Supabase 환경 변수를 설정해 주세요.");
      return;
    }

    const draft = replyDraftByParent[parentId] ?? {
      nickname: "",
      content: "",
      adminPassword: "",
    };
    const nickname = draft.nickname.trim();
    const content = draft.content.trim();
    if (!nickname || !content || replySubmittingByParent[parentId]) return;

    setGuestbookError(null);

    const lowered = content.toLowerCase();
    const hasBannedWord = BANNED_WORDS.some((word) => lowered.includes(word));
    const hasUrl = /(https?:\/\/|www\.)/i.test(content);
    const hasRepeatedSpam = /(.)\1{6,}/.test(content);
    const isTooManySameChars =
      content.replace(/\s/g, "").length > 0 &&
      new Set(content.replace(/\s/g, "")).size <= 2 &&
      content.length > 24;
    const lastSubmit = lastGuestSubmitRef.current;
    const isDuplicateFastSubmit =
      lastSubmit &&
      lastSubmit.content === content &&
      Date.now() - lastSubmit.at < 30_000;

    if (hasBannedWord) {
      setGuestbookError("욕설/비속어가 포함된 메시지는 등록할 수 없습니다.");
      return;
    }
    if (hasUrl || hasRepeatedSpam || isTooManySameChars || isDuplicateFastSubmit) {
      setGuestbookError("스팸으로 의심되는 메시지는 등록할 수 없습니다.");
      return;
    }

    setReplySubmittingByParent((prev) => ({ ...prev, [parentId]: true }));
    try {
      const response = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          content,
          parentId,
          adminPassword: draft.adminPassword,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        entry?: GuestbookEntry;
      };
      if (!response.ok || !payload.entry) {
        throw new Error(payload.error || "Failed to submit reply");
      }

      const inserted = payload.entry;
      setGuestbookEntries((prev) =>
        prev.some((item) => item.id === inserted.id) ? prev : [inserted, ...prev]
      );
      lastGuestSubmitRef.current = { content, at: Date.now() };
      setReplyDraftByParent((prev) => ({
        ...prev,
        [parentId]: { nickname: "", content: "", adminPassword: "" },
      }));
      setActiveReplyParentId(null);
    } catch (submitError) {
      console.error("Failed to submit reply:", submitError);
      setGuestbookError("답글 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setReplySubmittingByParent((prev) => ({ ...prev, [parentId]: false }));
    }
  };

  const handleLike = async (photoId: string) => {
    const driveFileId = normalizePhotoLikeId(photoId);
    if (!driveFileId || !isSupabaseConfigured || likingByPhoto[driveFileId]) return;

    const now = Date.now();
    const lastClick = lastLikeClickAtRef.current[driveFileId] ?? 0;
    if (now - lastClick < 700) return;
    lastLikeClickAtRef.current[driveFileId] = now;

    const previousCount = likesRef.current[driveFileId] ?? 0;
    setLikingByPhoto((prev) => ({ ...prev, [driveFileId]: true }));
    setLikesByPhoto((prev) => ({ ...prev, [driveFileId]: previousCount + 1 }));

    try {
      const { error: insertError } = await supabase
        .from("photo_likes")
        .insert({ photo_id: driveFileId });

      if (insertError) {
        throw insertError;
      }
    } catch (likeError) {
      console.error("Failed to update like:", likeError);
      setLikesByPhoto((prev) => ({ ...prev, [driveFileId]: previousCount }));
    } finally {
      setLikingByPhoto((prev) => ({ ...prev, [driveFileId]: false }));
    }
  };

  const filterSelections = useMemo(
    () => ({
      date: selectedDateTag,
      location: selectedLocationTag,
      moment: selectedMomentTag,
      with: selectedWithTag,
    }),
    [selectedDateTag, selectedLocationTag, selectedMomentTag, selectedWithTag]
  );

  const filtersActive =
    selectedDateTag !== "all" ||
    selectedLocationTag !== "all" ||
    selectedMomentTag !== "all" ||
    selectedWithTag !== "all";

  const dropdownTags = useMemo(() => {
    const dateCandidates = images.filter((image) =>
      matchesImageSelections(image, filterSelections, { date: true })
    );
    const locationCandidates = images.filter((image) =>
      matchesImageSelections(image, filterSelections, { location: true })
    );
    const momentCandidates = images.filter((image) =>
      matchesImageSelections(image, filterSelections, { moment: true })
    );
    const withCandidates = images.filter((image) =>
      matchesImageSelections(image, filterSelections, { with: true })
    );

    return {
      date: Array.from(
        new Map(
          dateCandidates
            .map((image) => ({
              value: image.folderName,
              label: image.scheduleDisplay || image.folderName,
              sortKey: image.scheduleDateKey || image.folderSortKey || 0,
            }))
            .filter((item) => Boolean(item.value))
            .map((item) => [item.value, item] as const)
        ).values()
      ).sort((a, b) => (b.sortKey ?? 0) - (a.sortKey ?? 0)),
      location: Array.from(
        new Set(
          locationCandidates
            .map((image) => image.locationTag)
            .filter((tag): tag is string => Boolean(tag))
        )
      ).sort((a, b) => a.localeCompare(b)),
      moment: Array.from(
        new Set(
          momentCandidates
            .map((image) => image.momentTag)
            .filter((tag): tag is string => Boolean(tag))
        )
      ).sort((a, b) => a.localeCompare(b)),
      with: Array.from(
        new Set(
          withCandidates.flatMap((image) => image.withTags).filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    };
  }, [images, filterSelections]);

  const dropdownOptionCounts = useMemo(() => {
    if (!filtersActive) return null;

    const dateCount: Record<string, number> = {};
    for (const image of images) {
      if (!matchesImageSelections(image, filterSelections, { date: true })) continue;
      if (!image.folderName) continue;
      dateCount[image.folderName] = (dateCount[image.folderName] ?? 0) + 1;
    }

    const locationCount: Record<string, number> = {};
    for (const image of images) {
      if (!matchesImageSelections(image, filterSelections, { location: true })) continue;
      const tag = image.locationTag;
      if (!tag) continue;
      locationCount[tag] = (locationCount[tag] ?? 0) + 1;
    }

    const momentCount: Record<string, number> = {};
    for (const image of images) {
      if (!matchesImageSelections(image, filterSelections, { moment: true })) continue;
      const tag = image.momentTag;
      if (!tag) continue;
      momentCount[tag] = (momentCount[tag] ?? 0) + 1;
    }

    const withCount: Record<string, number> = {};
    for (const image of images) {
      if (!matchesImageSelections(image, filterSelections, { with: true })) continue;
      for (const tag of image.withTags) {
        if (!tag) continue;
        withCount[tag] = (withCount[tag] ?? 0) + 1;
      }
    }

    return { date: dateCount, location: locationCount, moment: momentCount, with: withCount };
  }, [images, filterSelections, filtersActive]);

  const dateYearGroups = useMemo(
    () => getDateYearGroups(dropdownTags.date),
    [dropdownTags.date]
  );

  useEffect(() => {
    if (loading) return;
    if (images.length === 0) return;
    if (
      selectedDateTag !== "all" &&
      !dropdownTags.date.some((option) => option.value === selectedDateTag)
    ) {
      setSelectedDateTag("all");
    }
    if (
      selectedLocationTag !== "all" &&
      !dropdownTags.location.includes(selectedLocationTag)
    ) {
      setSelectedLocationTag("all");
    }
    if (selectedMomentTag !== "all" && !dropdownTags.moment.includes(selectedMomentTag)) {
      setSelectedMomentTag("all");
    }
    if (selectedWithTag !== "all" && !dropdownTags.with.includes(selectedWithTag)) {
      setSelectedWithTag("all");
    }
  }, [
    dropdownTags.date,
    dropdownTags.location,
    dropdownTags.moment,
    dropdownTags.with,
    selectedDateTag,
    selectedLocationTag,
    selectedMomentTag,
    selectedWithTag,
    loading,
    images.length,
  ]);

  const filteredImages = useMemo(
    () => images.filter((image) => matchesImageSelections(image, filterSelections)),
    [images, filterSelections]
  );

  const sortedFilteredImages = useMemo(
    () =>
      [...filteredImages].sort((a, b) => {
        if (sortOrder === "popular") {
          const likeDiff =
            (likesByPhoto[b.id] ?? 0) - (likesByPhoto[a.id] ?? 0);
          if (likeDiff !== 0) return likeDiff;
          if (b.folderSortKey !== a.folderSortKey) {
            return b.folderSortKey - a.folderSortKey;
          }
          return a.id.localeCompare(b.id);
        }
        if (sortOrder === "latest") {
          if (a.folderSortKey !== b.folderSortKey) {
            return b.folderSortKey - a.folderSortKey;
          }
          return b.name.localeCompare(a.name, undefined, {
            numeric: true,
            sensitivity: "base",
          });
        }
        if (a.folderSortKey !== b.folderSortKey) {
          return a.folderSortKey - b.folderSortKey;
        }
        return a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }),
    [filteredImages, sortOrder, likesByPhoto]
  );

  const filteredTotal = sortedFilteredImages.length;

  useEffect(() => {
    if (!pendingGalleryBrowseScrollRef.current) return;
    if (loading) return;
    if (selectedDateTag === "all") return;

    const tryScroll = (attemptsLeft: number) => {
      const el = galleryBrowseRef.current;
      if (el) {
        pendingGalleryBrowseScrollRef.current = false;
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (attemptsLeft <= 0) {
        pendingGalleryBrowseScrollRef.current = false;
        return;
      }
      window.requestAnimationFrame(() => tryScroll(attemptsLeft - 1));
    };

    window.requestAnimationFrame(() => tryScroll(12));
  }, [loading, selectedDateTag, filteredTotal]);

  useEffect(() => {
    sortedFilteredImagesRef.current = sortedFilteredImages;
  }, [sortedFilteredImages]);

  // id 로 라이트박스를 연다. 현재 정렬·필터 배열에 있으면 바로, 없으면 필터를
  // 전체로 리셋하고 예약해 둔다(아래 effect 가 배열 갱신 후 연다). 베스트픽처럼
  // 전체 기준으로 뽑힌 사진이 필터 때문에 안 보여도 정확히 그 사진이 열리게 한다.
  const openPhotoById = useCallback((photoId: string) => {
    const idx = sortedFilteredImagesRef.current.findIndex((img) => img.id === photoId);
    if (idx >= 0) {
      setLightboxIndex(idx);
      return;
    }
    setPendingOpenPhotoId(photoId);
    setSelectedDateTag("all");
    setSelectedLocationTag("all");
    setSelectedMomentTag("all");
    setSelectedWithTag("all");
  }, []);

  useEffect(() => {
    if (!pendingOpenPhotoId) return;
    const idx = sortedFilteredImages.findIndex((img) => img.id === pendingOpenPhotoId);
    if (idx >= 0) {
      setLightboxIndex(idx);
      setPendingOpenPhotoId(null);
    }
  }, [pendingOpenPhotoId, sortedFilteredImages]);

  useEffect(() => {
    lightboxOpenPhotoIdRef.current =
      lightboxIndex >= 0 ? sortedFilteredImages[lightboxIndex]?.id ?? null : null;
  }, [lightboxIndex, sortedFilteredImages]);

  const clearLightboxRestoreKey = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY);
    } catch {
      // ignore quota / private mode
    }
  }, []);

  const closeGalleryLightbox = useCallback(() => {
    clearLightboxRestoreKey();
    setLightboxIndex(-1);
  }, [clearLightboxRestoreKey]);

  const filterSelectionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${selectedDateTag}|${selectedLocationTag}|${selectedMomentTag}|${selectedWithTag}`;
    const previous = filterSelectionKeyRef.current;
    filterSelectionKeyRef.current = key;
    if (previous === null || previous === key) return;
    clearLightboxRestoreKey();
    setLightboxIndex(-1);
    setPhotoDetailModalImage(null);
  }, [
    selectedDateTag,
    selectedLocationTag,
    selectedMomentTag,
    selectedWithTag,
    clearLightboxRestoreKey,
  ]);

  const consumeLightboxRestoreFromSession = useCallback(() => {
    if (typeof window === "undefined") return false;
    if (lightboxIndexRef.current >= 0) return false;
    const params = new URLSearchParams(urlQueryString.replace(/^\?/, ""));
    if (params.get(QUERY_PHOTO)) return false;
    const id = window.sessionStorage.getItem(SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY)?.trim();
    if (!id) return false;
    const idx = sortedFilteredImagesRef.current.findIndex((img) => img.id === id);
    if (idx < 0) return false;
    window.sessionStorage.removeItem(SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY);
    setLightboxIndex(idx);
    return true;
  }, [urlQueryString]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(SCROLL_RESTORE_VIEW_KEY, viewMode);
    } catch {
      // ignore quota / private mode
    }
  }, [viewMode]);

  useEffect(() => {
    const persistLightboxWhenLeaving = () => {
      if (typeof document === "undefined") return;
      if (document.visibilityState !== "hidden") return;
      if (lightboxIndexRef.current < 0) return;
      const id = lightboxOpenPhotoIdRef.current;
      if (!id) return;
      try {
        window.sessionStorage.setItem(SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY, id);
      } catch {
        // ignore
      }
    };
    document.addEventListener("visibilitychange", persistLightboxWhenLeaving);
    window.addEventListener("pagehide", persistLightboxWhenLeaving);
    return () => {
      document.removeEventListener("visibilitychange", persistLightboxWhenLeaving);
      window.removeEventListener("pagehide", persistLightboxWhenLeaving);
    };
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void consumeLightboxRestoreFromSession();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [consumeLightboxRestoreFromSession]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      void consumeLightboxRestoreFromSession();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [consumeLightboxRestoreFromSession]);

  useEffect(() => {
    if (loading) return;
    if (sortedFilteredImages.length === 0) return;
    void consumeLightboxRestoreFromSession();
  }, [loading, sortedFilteredImages, consumeLightboxRestoreFromSession]);

  useEffect(() => {
    if (!didHydrateFiltersFromUrlRef.current) return;

    const awaitingRecordDateKey =
      pendingRecordDateKeyRef.current != null ||
      (urlDateKeyRaw.length > 0 && selectedDateTag === "all");
    if (awaitingRecordDateKey && (loading || images.length === 0)) return;

    const params = new URLSearchParams(urlQueryString.replace(/^\?/, ""));
    const setOrDelete = (key: string, value: string, fallback: string) => {
      if (!value || value === fallback) {
        params.delete(key);
        return;
      }
      params.set(key, value);
    };

    setOrDelete(QUERY_DATE, selectedDateTag, "all");
    setOrDelete(QUERY_PLACE, selectedLocationTag, "all");
    setOrDelete(QUERY_MOMENT, selectedMomentTag, "all");
    setOrDelete(QUERY_WITH, selectedWithTag, "all");
    setOrDelete(QUERY_SORT, sortOrder, "latest");
    setOrDelete(QUERY_VIEW, viewMode, "grid");
    params.delete("location");
    if (selectedDateTag !== "all" || !awaitingRecordDateKey) {
      params.delete(QUERY_DATE_KEY);
    }

    const nextQuery = params.toString();
    const currentQuery = urlQueryString.replace(/^\?/, "");
    if (nextQuery === currentQuery) return;

    const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
    skipNextUrlHydrationRef.current = true;
    window.history.pushState(null, "", nextUrl);
    setUrlQueryString(nextQuery ? `?${nextQuery}` : "");
  }, [
    pathname,
    selectedDateTag,
    selectedLocationTag,
    selectedMomentTag,
    selectedWithTag,
    sortOrder,
    urlQueryString,
    urlDateKeyRaw,
    viewMode,
    loading,
    images.length,
  ]);

  const visibleGalleryImages = useMemo(
    () => sortedFilteredImages.slice(0, visibleCount),
    [sortedFilteredImages, visibleCount]
  );

  useEffect(() => {
    const previous = lastDateLocationSelectionRef.current;
    lastDateLocationSelectionRef.current = {
      date: selectedDateTag,
      location: selectedLocationTag,
    };
    if (!previous) return;

    const justResetToAll =
      selectedDateTag === "all" &&
      selectedLocationTag === "all" &&
      (previous.date !== "all" || previous.location !== "all");
    if (!justResetToAll) return;
    if (sortedFilteredImages.length === 0) return;

    setVisibleCount((count) => Math.max(count, 1));
    const firstPhotoId = sortedFilteredImages[0]?.id;
    if (!firstPhotoId) return;

    window.requestAnimationFrame(() => {
      scrollToPhoto(firstPhotoId);
    });
  }, [selectedDateTag, selectedLocationTag, sortedFilteredImages]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const persistScrollState = () => {
      if (lightboxIndexRef.current >= 0) return;
      const nodes = document.querySelectorAll<HTMLElement>('[id^="photo-"]');
      const topCandidate = Array.from(nodes).find((node) => node.getBoundingClientRect().bottom > 120);
      const photoId = topCandidate?.id.replace("photo-", "");
      if (photoId) {
        window.sessionStorage.setItem(SCROLL_RESTORE_PHOTO_KEY, photoId);
      }
      window.sessionStorage.setItem(SCROLL_RESTORE_Y_KEY, String(window.scrollY));
      window.sessionStorage.setItem(SCROLL_RESTORE_VIEW_KEY, viewModeRef.current);
      if (viewModeRef.current === "grid") {
        window.sessionStorage.setItem(
          SCROLL_RESTORE_GRID_VISIBLE_KEY,
          String(visibleCountRef.current)
        );
      }
    };

    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        persistScrollState();
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", persistScrollState);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", persistScrollState);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    if (viewMode !== "grid") return;
    const initial = Math.min(GRID_INITIAL_LOAD, filteredTotal || GRID_INITIAL_LOAD);
    setVisibleCount(initial);
  }, [
    selectedDateTag,
    selectedLocationTag,
    selectedMomentTag,
    selectedWithTag,
    sortOrder,
    images.length,
    filteredTotal,
    viewMode,
  ]);

  useEffect(() => {
    if (didRestoreScrollFromSessionRef.current) return;
    if (loading) return;
    if (sortedFilteredImages.length === 0) return;
    const params = new URLSearchParams(urlQueryString.replace(/^\?/, ""));
    if (params.get(QUERY_PHOTO)) return;
    if (typeof window === "undefined") return;

    const pendingLightboxId = window.sessionStorage
      .getItem(SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY)
      ?.trim();
    if (pendingLightboxId) return;

    const urlSaysGrid = params.get(QUERY_VIEW)?.toLowerCase() === "grid";
    const sessionView = window.sessionStorage.getItem(SCROLL_RESTORE_VIEW_KEY);
    const restoreAsGrid =
      urlSaysGrid || (sessionView === "grid" && params.get(QUERY_VIEW) == null);

    const savedY = Number(window.sessionStorage.getItem(SCROLL_RESTORE_Y_KEY) ?? "");

    if (restoreAsGrid) {
      didRestoreScrollFromSessionRef.current = true;
      setViewMode((prev) => (prev === "grid" ? prev : "grid"));
      const savedVisibleRaw = window.sessionStorage.getItem(SCROLL_RESTORE_GRID_VISIBLE_KEY);
      const savedVisible = Number.parseInt(savedVisibleRaw ?? "", 10);
      const cap = sortedFilteredImages.length;
      if (Number.isFinite(savedVisible) && savedVisible > 0) {
        setVisibleCount((c) => Math.max(c, Math.min(savedVisible, cap)));
      } else {
        setVisibleCount((c) => Math.max(c, Math.min(GRID_INITIAL_LOAD, cap)));
      }
      if (Number.isFinite(savedY) && savedY > 0) {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: savedY, behavior: "auto" });
        });
      }
      return;
    }

    const savedPhotoId = window.sessionStorage.getItem(SCROLL_RESTORE_PHOTO_KEY)?.trim();
    if (savedPhotoId) {
      const idx = sortedFilteredImages.findIndex((img) => img.id === savedPhotoId);
      if (idx >= 0) {
        didRestoreScrollFromSessionRef.current = true;
        setViewMode("feed");
        setVisibleCount((c) => Math.max(c, idx + 1));
        feedScrollTargetIdRef.current = savedPhotoId;
        setFeedScrollPriorityId(savedPhotoId);
        setFeedScrollSession((n) => n + 1);
        return;
      }
    }

    if (Number.isFinite(savedY) && savedY > 0) {
      didRestoreScrollFromSessionRef.current = true;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: "auto" });
      });
    }
  }, [loading, sortedFilteredImages, urlQueryString]);

  const fetchNextPage = useCallback(() => {
    const pageSize = viewMode === "grid" ? GRID_PAGE_SIZE : GALLERY_PAGE_SIZE;
    setVisibleCount((previous) =>
      Math.min(previous + pageSize, filteredTotal)
    );
  }, [filteredTotal, viewMode]);

  // 그리드는 위 이펙트 + 스크롤 복원이 담당. 피드일 때만 초기 개수를 맞춘다(viewMode로 한 프레임 URL 지연도 처리).
  useEffect(() => {
    if (viewMode === "grid" || urlViewMode === "grid") return;
    const initial = GALLERY_PAGE_SIZE;
    setVisibleCount(Math.min(initial, filteredTotal || initial));
  }, [
    selectedDateTag,
    selectedLocationTag,
    selectedMomentTag,
    selectedWithTag,
    sortOrder,
    images.length,
    filteredTotal,
    urlViewMode,
    viewMode,
  ]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || visibleCount >= filteredTotal) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.unobserve(node);
        fetchNextPage();
      },
      { root: null, rootMargin: "1200px 0px", threshold: 0 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleCount, filteredTotal, viewMode, fetchNextPage]);

  useEffect(() => {
    if (viewMode !== "grid") return;
    if (visibleCount >= filteredTotal) return;

    const measureAndLoad = () => {
      const minRequired = Math.min(GRID_MIN_VISIBLE_COUNT, filteredTotal);
      const needsMinBatch = visibleCount < minRequired;
      const gridHeight = gridListRef.current?.getBoundingClientRect().height ?? 0;
      const needsMoreByHeight =
        gridHeight > 0 && gridHeight < window.innerHeight;

      if (needsMinBatch || needsMoreByHeight) {
        fetchNextPage();
      }
    };

    const rafId = window.requestAnimationFrame(measureAndLoad);
    return () => window.cancelAnimationFrame(rafId);
  }, [viewMode, visibleCount, filteredTotal, fetchNextPage]);

  useEffect(() => {
    if (viewMode !== "grid") return;
    if (visibleCount >= filteredTotal) return;

    const maybeLoadByScroll = () => {
      if (visibleCount >= filteredTotal) return;
      const scrollBottom = window.scrollY + window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      if (docHeight - scrollBottom < 1200) {
        fetchNextPage();
      }
    };

    window.addEventListener("scroll", maybeLoadByScroll, { passive: true });
    window.addEventListener("resize", maybeLoadByScroll);
    maybeLoadByScroll();

    return () => {
      window.removeEventListener("scroll", maybeLoadByScroll);
      window.removeEventListener("resize", maybeLoadByScroll);
    };
  }, [viewMode, visibleCount, filteredTotal, fetchNextPage]);

  const handleViewModeToggle = () => {
    const desktopAnchor = sortAnchorDesktopRef.current;
    const mobileAnchor = sortAnchorMobileRef.current;
    const anchor =
      desktopAnchor && desktopAnchor.offsetParent !== null ? desktopAnchor : mobileAnchor;
    anchor?.scrollIntoView({ behavior: "smooth", block: "start" });
    setViewMode((prev) => {
      const next = prev === "feed" ? "grid" : "feed";
      if (next === "grid") {
        setVisibleCount(Math.min(GRID_INITIAL_LOAD, filteredTotal || GRID_INITIAL_LOAD));
      } else {
        setVisibleCount(Math.min(GALLERY_PAGE_SIZE, filteredTotal || GALLERY_PAGE_SIZE));
      }
      return next;
    });
  };

  useEffect(() => {
    if (viewMode === "grid") {
      setFeedScrollPriorityId(null);
    }
  }, [viewMode]);

  useEffect(() => {
    if (!guestbookModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGuestbookModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [guestbookModalOpen]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("guestbook") === "1") {
      setGuestbookModalOpen(true);
      params.delete("guestbook");
      const q = params.toString();
      window.history.replaceState(null, "", q ? `${window.location.pathname}?${q}` : window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const handler = () => setGuestbookModalOpen(true);
    window.addEventListener("open-guestbook", handler);
    return () => window.removeEventListener("open-guestbook", handler);
  }, []);

  const bestPicks = useMemo(() => {
    const byLikes = (a: DriveImage, b: DriveImage) => {
      const likeDiff = (likesByPhoto[b.id] ?? 0) - (likesByPhoto[a.id] ?? 0);
      if (likeDiff !== 0) return likeDiff;
      return a.id.localeCompare(b.id);
    };
    return [...images].sort(byLikes).slice(0, 6);
  }, [images, likesByPhoto]);

  const heroStatItems = useMemo(() => {
    const items: { value: number; label: string; href?: string }[] = [];
    if (heroSetSuccessCount != null) {
      items.push({ value: heroSetSuccessCount, label: "SET SUCCESS", href: "/records" });
    }
    if (heroGamesCount != null) {
      items.push({ value: heroGamesCount, label: "GAMES", href: "/records" });
    }
    if (!loading && !error && images.length > 0) {
      items.push({ value: images.length, label: "PHOTOS" });
    }
    return items;
  }, [heroSetSuccessCount, heroGamesCount, loading, error, images.length]);

  const heroImage = useMemo(
    () => images.find((image) => image.tags.includes("#hero")) ?? images[0],
    [images]
  );

  const nextMatch = useMemo(
    () => getNextDaeinMatch(scheduleMatches),
    [scheduleMatches]
  );

  const hyundaiStreak = useMemo(
    () => getHyundaiStreak(scheduleMatches),
    [scheduleMatches]
  );

  const weeklyMatches = useMemo(
    () => getWeeklyMatches(scheduleMatches),
    [scheduleMatches]
  );

  const heroBackgroundTranslate = Math.max(-heroScrollY * 0.12, -140);
  const heroTextTranslate = Math.max(-heroScrollY * 0.32, -220);

  const scrollToGallery = () => {
    galleryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const showShareToast = useCallback((message: string) => {
    if (shareToastTimerRef.current) {
      clearTimeout(shareToastTimerRef.current);
    }
    setShareToast(message);
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareToast(null);
      shareToastTimerRef.current = null;
    }, 3800);
  }, []);

  const closePhotoDetailModal = useCallback(() => {
    setPhotoDetailModalImage(null);
    const params = new URLSearchParams(urlQueryString);
    params.delete(QUERY_PHOTO);
    const nextQuery = params.toString();
    skipNextUrlHydrationRef.current = true;
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
    setUrlQueryString(nextQuery ? `?${nextQuery}` : "");
  }, [pathname, router, urlQueryString]);

  useEffect(() => {
    const params = new URLSearchParams(urlQueryString);
    const raw = params.get(QUERY_PHOTO);
    const photoId = raw?.trim() ?? "";
    if (!photoId) {
      photoParamHandledRef.current = null;
      return;
    }
    if (loading) return;
    if (images.length === 0) return;

    const found = images.find((img) => img.id === photoId);
    if (!found) {
      if (photoParamHandledRef.current !== `missing:${photoId}`) {
        photoParamHandledRef.current = `missing:${photoId}`;
        showShareToast("링크의 사진을 찾을 수 없습니다.");
        const nextParams = new URLSearchParams(urlQueryString);
        nextParams.delete(QUERY_PHOTO);
        const nextQuery = nextParams.toString();
        skipNextUrlHydrationRef.current = true;
        router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
        setUrlQueryString(nextQuery ? `?${nextQuery}` : "");
      }
      return;
    }

    const openKey = `open:${photoId}`;
    if (photoParamHandledRef.current === openKey) return;
    photoParamHandledRef.current = openKey;
    try {
      window.sessionStorage.removeItem(SCROLL_RESTORE_LIGHTBOX_PHOTO_KEY);
    } catch {
      // ignore
    }
    setLightboxIndex(-1);
    setPhotoDetailModalImage(found);
  }, [images, loading, pathname, router, showShareToast, urlQueryString]);

  const publicPageUrl = useMemo(
    () => buildPublicPageUrl("/", urlQueryString),
    [urlQueryString]
  );

  const copyPhotoShareLink = useCallback(
    async (photoId: string) => {
      const url = buildPhotoDetailPageUrl(photoId);
      const text = buildPhotoShareClipboardText(photoId);

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          // title/text 없이 url만 전달 — 카카오톡 등에서 링크·본문이 두 말풍선으로 쪼개지는 현상 완화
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

  const handleFeedShareDelegation = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const el = (event.target as HTMLElement).closest("[data-photo-share]");
      if (!el) return;
      const id = el.getAttribute("data-photo-share");
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      void copyPhotoShareLink(id);
    },
    [copyPhotoShareLink]
  );

  const copyCurrentPageUrl = async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(publicPageUrl);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyPageLink = async () => {
    const ok = await copyCurrentPageUrl();
    if (ok) {
      showShareToast("주소가 복사되었습니다. 원하는 곳에 붙여넣으세요!");
      setShareMenuOpen(false);
    } else {
      window.prompt("주소를 복사해 주세요:", publicPageUrl);
    }
  };

  const handleTwitterShare = () => {
    const draft = `${GALLERY_SHARE_TITLE}\n\n${publicPageUrl}`;
    window.open(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(draft)}`,
      "_blank",
      "noopener,noreferrer"
    );
    setShareMenuOpen(false);
  };

  const handleInstagramShare = async () => {
    const ok = await copyCurrentPageUrl();
    if (ok) {
      showShareToast(
        "링크를 복사했습니다. 인스타 스토리나 프로필에 공유해 보세요!"
      );
    } else {
      window.prompt("주소를 복사해 주세요:", publicPageUrl);
    }
    setShareMenuOpen(false);
  };

  const applyTagToggle = (
    tag: string,
    type: "date" | "location" | "moment" | "with"
  ) => {
    if (type === "date") {
      setSelectedDateTag((prev) => (prev === tag ? "all" : tag));
      return;
    }
    if (type === "location") {
      setSelectedLocationTag((prev) => (prev === tag ? "all" : tag));
      return;
    }
    if (type === "moment") {
      setSelectedMomentTag((prev) => (prev === tag ? "all" : tag));
      return;
    }
    setSelectedWithTag((prev) => (prev === tag ? "all" : tag));
  };

  useEffect(() => {
    if (!shareMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShareMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shareMenuOpen]);

  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current) {
        clearTimeout(shareToastTimerRef.current);
      }
    };
  }, []);

  const dateDropdownCountProps =
    filtersActive && dropdownOptionCounts
      ? { showOptionCounts: true as const, optionCounts: dropdownOptionCounts.date }
      : { showOptionCounts: false as const };

  const locationDropdownCountProps =
    filtersActive && dropdownOptionCounts
      ? { showOptionCounts: true as const, optionCounts: dropdownOptionCounts.location }
      : { showOptionCounts: false as const };

  const withDropdownCountProps =
    filtersActive && dropdownOptionCounts
      ? { showOptionCounts: true as const, optionCounts: dropdownOptionCounts.with }
      : { showOptionCounts: false as const };

  const momentDropdownCountProps =
    filtersActive && dropdownOptionCounts
      ? { showOptionCounts: true as const, optionCounts: dropdownOptionCounts.moment }
      : { showOptionCounts: false as const };

  const mobileDateDropdownCountProps = dropdownOptionCounts
    ? {
        showOptionCounts: true as const,
        showZeroOptionCounts: true as const,
        optionCounts: dropdownOptionCounts.date,
      }
    : { showOptionCounts: false as const };

  const mobileLocationDropdownCountProps = dropdownOptionCounts
    ? {
        showOptionCounts: true as const,
        showZeroOptionCounts: true as const,
        optionCounts: dropdownOptionCounts.location,
      }
    : { showOptionCounts: false as const };

  const mobileWithDropdownCountProps = dropdownOptionCounts
    ? {
        showOptionCounts: true as const,
        showZeroOptionCounts: true as const,
        optionCounts: dropdownOptionCounts.with,
      }
    : { showOptionCounts: false as const };

  const mobileMomentDropdownCountProps = dropdownOptionCounts
    ? {
        showOptionCounts: true as const,
        showZeroOptionCounts: true as const,
        optionCounts: dropdownOptionCounts.moment,
      }
    : { showOptionCounts: false as const };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(PERSON_JSON_LD) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(IMAGE_GALLERY_JSON_LD) }}
      />
      <SiteNav />
      <div
        className={`fixed left-0 right-0 top-0 z-[55] transition-transform duration-300 ${
          showStickyHeader ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <div className="mx-auto mt-2 w-[calc(100%-16px)] max-w-[1280px] rounded-xl border border-white/35 bg-white/65 px-3 py-2 backdrop-blur-md sm:mt-3 sm:w-[calc(100%-24px)] sm:px-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium lowercase tracking-[0.04em] text-zinc-900">
              voto gallery
            </span>
            <span className="text-[10px] text-zinc-500 sm:text-xs">
              © 2025 VOTO. All rights reserved.
            </span>
          </div>
          <div className="space-y-2 pb-1">
            <div className="md:hidden touch-pan-x overflow-x-auto whitespace-nowrap hide-scrollbar">
              <div className="relative z-[1] inline-flex items-center gap-2 pr-1">
                <FilterDropdown
                  label="DATE"
                  selected={selectedDateTag}
                  options={dropdownTags.date}
                  groups={dateYearGroups}
                  onSelect={setSelectedDateTag}
                  allLabel="all"
                  className="w-[17.5rem] shrink-0"
                  {...mobileDateDropdownCountProps}
                />
                <FilterDropdown
                  label="LOCATION"
                  selected={selectedLocationTag}
                  options={dropdownTags.location.map((tag) => ({
                    value: tag,
                    label: tag,
                  }))}
                  onSelect={setSelectedLocationTag}
                  allLabel="all"
                  className="w-[11.5rem] shrink-0"
                  {...mobileLocationDropdownCountProps}
                />
                <FilterDropdown
                  label="WITH"
                  selected={selectedWithTag}
                  options={dropdownTags.with.map((tag) => ({
                    value: tag,
                    label: tag,
                  }))}
                  onSelect={setSelectedWithTag}
                  allLabel="all"
                  className="w-[10.5rem] shrink-0"
                  {...mobileWithDropdownCountProps}
                />
                <FilterDropdown
                  label="MOMENT"
                  selected={selectedMomentTag}
                  options={dropdownTags.moment.map((tag) => ({
                    value: tag,
                    label: tag,
                  }))}
                  onSelect={setSelectedMomentTag}
                  allLabel="all"
                  className="w-[11rem] shrink-0"
                  {...mobileMomentDropdownCountProps}
                />
                <FilterDropdown
                  label="SORT"
                  selected={sortOrder}
                  options={[
                    { value: "latest", label: "최신순" },
                    { value: "oldest", label: "오래된 순" },
                    { value: "popular", label: "인기순" },
                  ]}
                  onSelect={(value) =>
                    setSortOrder(value as "latest" | "oldest" | "popular")
                  }
                  allLabel="기본"
                  className="w-[10rem] shrink-0"
                />
              </div>
            </div>

            <div className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.25fr)_minmax(0,1.15fr)_minmax(0,1.15fr)_minmax(0,1fr)] md:gap-2">
              <FilterDropdown
                label="DATE"
                selected={selectedDateTag}
                options={dropdownTags.date}
                groups={dateYearGroups}
                onSelect={setSelectedDateTag}
                allLabel="all"
                className="w-full"
                {...mobileDateDropdownCountProps}
              />
              <FilterDropdown
                label="LOCATION"
                selected={selectedLocationTag}
                options={dropdownTags.location.map((tag) => ({
                  value: tag,
                  label: tag,
                }))}
                onSelect={setSelectedLocationTag}
                allLabel="all"
                className="w-full"
                {...mobileLocationDropdownCountProps}
              />
              <FilterDropdown
                label="WITH"
                selected={selectedWithTag}
                options={dropdownTags.with.map((tag) => ({
                  value: tag,
                  label: tag,
                }))}
                onSelect={setSelectedWithTag}
                allLabel="all"
                className="w-full"
                {...mobileWithDropdownCountProps}
              />
              <FilterDropdown
                label="MOMENT"
                selected={selectedMomentTag}
                options={dropdownTags.moment.map((tag) => ({
                  value: tag,
                  label: tag,
                }))}
                onSelect={setSelectedMomentTag}
                allLabel="all"
                className="w-full"
                {...momentDropdownCountProps}
              />
              <FilterDropdown
                label="SORT"
                selected={sortOrder}
                options={[
                  { value: "latest", label: "최신순" },
                  { value: "oldest", label: "오래된 순" },
                  { value: "popular", label: "인기순" },
                ]}
                onSelect={(value) =>
                  setSortOrder(value as "latest" | "oldest" | "popular")
                }
                allLabel="기본"
                className="w-full"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setGuestbookModalOpen(true)}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#b18f00] bg-[#FFD200] px-3 py-2 text-[12px] font-bold text-black shadow-[0_6px_12px_rgba(0,0,0,0.16)] transition duration-150 active:scale-95"
              >
                <Heart className="h-4 w-4" aria-hidden />
                방명록
              </button>
              <button
                type="button"
                onClick={handleViewModeToggle}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#b18f00] bg-[#FFD200] px-3 py-2 text-[12px] font-bold text-black shadow-[0_6px_12px_rgba(0,0,0,0.16)] transition duration-150 active:scale-95"
              >
                {viewMode === "feed" ? (
                  <>
                    <LayoutGrid className="h-4 w-4" aria-hidden />
                    Grid
                  </>
                ) : (
                  <>
                    <StretchHorizontal className="h-4 w-4" aria-hidden />
                    Feed
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <section className="relative flex h-screen w-full flex-col overflow-hidden bg-black">
        <div
          className="absolute inset-0 will-change-transform"
          style={{ transform: `translate3d(0, ${heroBackgroundTranslate}px, 0)` }}
        >
          <Image
            src="/hero.jpg"
            alt="김다인 선수"
            fill
            priority
            unoptimized
            className="object-cover object-[center_25%]"
            sizes="100vw"
          />
        </div>

        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.35) 45%, rgba(0,0,0,0.8) 100%)",
          }}
        />

        <Recap2026Banner className="relative z-10 shrink-0 px-4 pt-4 sm:px-8 sm:pt-6" />
        <DebutAnniversaryBanner className="relative z-10 shrink-0 px-4 pt-4 sm:px-8 sm:pt-6" />
        <SeasonOpeningBanner className="relative z-10 shrink-0 px-4 pt-4 sm:px-8 sm:pt-6" />
        <Recap2026Popup />

        <div
          className={`relative z-10 flex min-h-0 flex-1 flex-col items-center justify-end px-6 pb-16 text-center text-white transition-all duration-1000 sm:pb-20 ${
            heroVisible ? "opacity-100" : "opacity-0"
          }`}
          style={{ transform: `translate3d(0, ${heroTextTranslate}px, 0)` }}
        >
          <p
            className="text-[11px] font-extrabold tracking-[0.32em] text-white sm:text-[12px]"
            style={{ textShadow: "0 1px 4px rgba(0,0,0,0.6)" }}
          >
            NO.3 · SETTER
          </p>
          <h1
            className="mt-2 text-[42px] font-black italic leading-none tracking-tight text-white sm:text-[56px]"
            style={{ fontStretch: "condensed" }}
          >
            KIM DAIN
          </h1>
          <p className="mt-2 text-[13px] font-medium tracking-[0.08em] text-white/80 sm:text-[14px]">
            현대건설 힐스테이트
          </p>

          {heroStatItems.length > 0 ? (
            <div className="mt-5 flex items-stretch justify-center gap-0 divide-x divide-white/20">
              {heroStatItems.map((stat) => {
                const inner = (
                  <>
                    <span
                      className="text-[22px] font-black italic tabular-nums leading-none tracking-tight text-white sm:text-[26px]"
                      style={{ fontStretch: "condensed" }}
                    >
                      {stat.value.toLocaleString("ko-KR")}
                    </span>
                    <span className="mt-1.5 text-[9px] font-semibold tracking-[0.18em] text-white/55 sm:text-[10px]">
                      {stat.label}
                    </span>
                  </>
                );
                return stat.href ? (
                  <Link
                    key={stat.label}
                    href={stat.href}
                    aria-label={`${stat.label} ${stat.value.toLocaleString("ko-KR")}`}
                    className="flex min-w-[88px] flex-col items-center px-4 py-1 transition hover:opacity-90 sm:min-w-[100px] sm:px-5"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div
                    key={stat.label}
                    className="flex min-w-[88px] flex-col items-center px-4 py-1 sm:min-w-[100px] sm:px-5"
                  >
                    {inner}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            <a
              href="https://www.instagram.com/voto_v3?igsh=NDZrcGhndXQybzNm&utm_source=qr"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/35 bg-white/10 px-3 py-2 text-[12px] font-semibold text-white/90 shadow-[0_8px_16px_rgba(0,0,0,0.22)] transition hover:-translate-y-0.5 hover:bg-white/20 hover:text-white active:scale-95"
              aria-label="Instagram 바로가기"
            >
              <Instagram className="h-4.5 w-4.5" aria-hidden />
              <span>voto</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyPageLink()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/35 bg-white/10 text-white/90 shadow-[0_8px_16px_rgba(0,0,0,0.22)] transition hover:-translate-y-0.5 hover:bg-white/20 hover:text-white active:scale-95"
              aria-label="공유 링크 복사"
            >
              <Share2 className="h-4.5 w-4.5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setGuestbookModalOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/35 bg-white/10 px-3 py-2 text-[12px] font-semibold text-white shadow-[0_8px_16px_rgba(0,0,0,0.22)] transition hover:-translate-y-0.5 hover:bg-white/20 active:scale-95"
            >
              <Heart className="h-4 w-4" aria-hidden />
              방명록 남기기
            </button>
          </div>

          <p className="mt-6 text-[11px] tracking-[0.2em] text-zinc-300 sm:text-xs">
            Photography by Voto.
          </p>

          <button
            type="button"
            onClick={scrollToGallery}
            className="mt-10 rounded-full border border-white/50 px-6 py-2 text-sm tracking-wide text-white transition hover:bg-white/10"
          >
            Explore Gallery
          </button>

          {loading ? (
            <p className="mt-3 text-[12px] text-zinc-400" aria-live="polite">
              사진 개수 불러오는 중…
            </p>
          ) : !error && images.length > 0 ? (
            <p className="mt-3 text-[12px] text-zinc-300">
              <a
                href={VOTO_GALLERY_DRIVE_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-white/35 underline-offset-2 transition hover:text-white hover:decoration-white/70"
              >
                다인이 사진{" "}
                <span className="tabular-nums font-semibold text-white">
                  {images.length.toLocaleString("ko-KR")}
                </span>
                장
              </a>
            </p>
          ) : null}

          <button
            type="button"
            onClick={scrollToGallery}
            className="mt-6 animate-bounce text-2xl text-zinc-200"
            aria-label="Scroll to gallery"
          >
            ↓
          </button>
        </div>
      </section>

      <div className="mb-6 mt-8 space-y-3 px-5 sm:mt-10 sm:px-8">
        {hyundaiStreak?.streakActive && hyundaiStreak.streak >= 2 ? (
          <div className="mx-auto flex w-fit max-w-[1100px] items-center justify-center gap-2 rounded-full bg-[#1E3A9E] px-4 py-2 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(30,58,158,0.22)]">
            <span aria-hidden>🔥</span>
            <span>현대건설 {hyundaiStreak.streak}연승 중!</span>
          </div>
        ) : null}

        {nextMatch ? (
          <div
            onClick={() => router.push("/schedule")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                router.push("/schedule");
              }
            }}
            role="button"
            tabIndex={0}
            className="relative mx-auto max-w-[1100px] cursor-pointer overflow-hidden rounded-2xl border border-[#3B82F6]/25 bg-gradient-to-br from-[#13257A] to-[#0A1550] p-4 shadow-[0_12px_32px_rgba(10,21,80,0.35)] sm:p-5"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute -right-2 top-1/2 -translate-y-1/2 select-none text-[88px] font-black italic leading-none tracking-tighter text-[#3B82F6]/20 sm:text-[110px]"
              style={{ fontStretch: "condensed" }}
            >
              VS
            </span>
            <div className="relative z-10 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-[0.16em] text-[#3B82F6]">
                  {[nextMatch.tournament, nextMatch.round].filter(Boolean).join(" ") ||
                    "다가오는 일정"}
                </p>
                <p
                  className="mt-1.5 truncate text-[20px] font-black italic leading-tight tracking-tight text-white sm:text-[24px]"
                  style={{ fontStretch: "condensed" }}
                >
                  {hyundaiMatchLabel(nextMatch)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-white/80">
                  <span>
                    {formatMatchDate(nextMatch.date)}
                    {nextMatch.startTime ? ` · ${nextMatch.startTime}` : ""}
                    {nextMatch.venue ? ` · ${nextMatch.venue}` : ""}
                  </span>
                  {nextMatch.homeAway === "홈" || nextMatch.homeAway === "원정" ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        nextMatch.homeAway === "홈"
                          ? "bg-amber-400/90 text-[#0A1550]"
                          : "bg-white/15 text-white"
                      }`}
                    >
                      {nextMatch.homeAway}
                    </span>
                  ) : null}
                </div>
              </div>
              <span className="relative z-10 flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0A1550]">
                일정 <ArrowRight className="h-3 w-3" aria-hidden />
              </span>
            </div>
          </div>
        ) : null}

        <section
          className="mx-auto grid max-w-[1100px] gap-3 sm:grid-cols-2"
          aria-label="이번주·다음주 현대건설 경기"
        >
          {(
            [
              { key: "this", title: "이번주", matches: weeklyMatches.thisWeek },
              { key: "next", title: "다음주", matches: weeklyMatches.nextWeek },
            ] as const
          ).map((week) => (
            <div
              key={week.key}
              className="overflow-hidden rounded-2xl border border-[#3B82F6]/20 bg-gradient-to-b from-[#13257A] to-[#0A1550] shadow-[0_10px_28px_rgba(10,21,80,0.28)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0A1550]/80 px-3.5 py-2.5">
                <h2 className="text-[13px] font-bold tracking-wide text-white">{week.title}</h2>
                <button
                  type="button"
                  onClick={() => router.push("/schedule")}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold text-white/80 transition hover:bg-white/20"
                >
                  일정
                  <ArrowRight className="h-3 w-3" aria-hidden />
                </button>
              </div>
              {week.matches.length === 0 ? (
                <p className="flex min-h-[88px] items-center justify-center px-4 py-5 text-center text-[13px] text-white/35">
                  예정 경기 없음
                </p>
              ) : (
                <ul className="divide-y divide-white/10">
                  {week.matches.map((m) => (
                    <li key={`${m.date}-${m.startTime}-${m.teamA}-${m.teamB}`}>
                      <button
                        type="button"
                        onClick={() => router.push("/schedule")}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition hover:bg-white/5"
                      >
                        <div className="min-w-0">
                          <p className="text-[12px] font-bold tabular-nums text-white">
                            {formatMatchWeekdayShort(m.date)}
                            {m.startTime ? (
                              <span className="ml-1.5 font-medium text-white/55">{m.startTime}</span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 truncate text-[13px] font-semibold text-white/90">
                            {hyundaiMatchLabel(m)}
                          </p>
                        </div>
                        {m.homeAway === "홈" || m.homeAway === "원정" ? (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              m.homeAway === "홈"
                                ? "bg-amber-400/90 text-[#0A1550]"
                                : "bg-white/15 text-white/85"
                            }`}
                          >
                            {m.homeAway}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>

        <div className="mx-auto grid max-w-[1100px] grid-cols-2 gap-3 sm:grid-cols-3">
          <div
            onClick={() => router.push("/saju")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                router.push("/saju");
              }
            }}
            role="button"
            tabIndex={0}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-[#D9C48A]/45 bg-[#131110] px-3 py-3"
          >
            <p className="truncate text-center text-[13px] font-medium text-[#E9E3D6]">
              다인이와 궁합테스트
            </p>
          </div>

          <div
            onClick={() => router.push("/photo")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                router.push("/photo");
              }
            }}
            role="button"
            tabIndex={0}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-[#C8202C]/45 bg-[#1a1214] px-3 py-3"
          >
            <p className="truncate text-center text-[13px] font-medium text-[#E9E3D6]">
              다인네컷 찍기
            </p>
          </div>

          <div
            onClick={() => router.push("/tier")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                router.push("/tier");
              }
            }}
            role="button"
            tabIndex={0}
            className="col-span-2 flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-[#00287A]/45 bg-[#0a1428] px-3 py-3 sm:col-span-1"
          >
            <p className="truncate text-center text-[13px] font-medium text-[#E9E3D6]">
              KOVO 취향표 만들기
            </p>
          </div>
        </div>

        {SHOW_RANKING_CALCULATOR_BANNER ? (
          <div
            onClick={() => router.push("/calculator")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                router.push("/calculator");
              }
            }}
            role="button"
            tabIndex={0}
            className="mx-auto flex max-w-[1100px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#1B6F6B]/50 bg-[#0E4744]/25 px-4 py-3"
          >
            <p className="min-w-0 truncate text-[13px] font-medium text-[#E9E3D6]">
              🏆 국제대회 랭킹 계산기 — FIVB 세계랭킹 포인트 예상 →
            </p>
          </div>
        ) : null}
      </div>

      <div
        id="gallery"
        ref={galleryRef}
        className="mx-auto min-h-screen w-full max-w-[1280px] bg-[#FFFFFF] px-5 pb-20 pt-8 sm:px-8 sm:pb-0 md:px-12"
      >
      <header className="mb-16 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-6">
          <div className="shrink-0 text-base font-medium lowercase tracking-[0.04em] sm:text-lg">
            voto gallery
          </div>
          <GalleryChangelog />
          <a href="/records" className="text-xs text-zinc-400 transition hover:text-zinc-700 underline-offset-2 hover:underline">경기 기록</a>
        </div>
        <div aria-hidden className="hidden h-6 w-16 shrink-0 sm:block" />
      </header>

      <main>
        {loading ? (
          <p className="text-sm text-zinc-500">Loading...</p>
        ) : error ? (
          <p className="text-sm text-red-500">{error}</p>
        ) : images.length > 0 ? (
          <>
            <section className="mb-10">
              <h2 className="mb-4 text-sm font-medium tracking-wide text-zinc-800">
                🏆 Best Picks
              </h2>
              <div className="mx-auto grid w-full max-w-[980px] grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                {bestPicks.map((image, index) => (
                  <button
                    key={`best-${image.id}`}
                    type="button"
                    onClick={() => openPhotoById(image.id)}
                    className="group relative aspect-square overflow-hidden rounded-xl bg-zinc-900 shadow-[0_8px_20px_rgba(0,0,0,0.12)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(0,40,122,0.18)]"
                  >
                    <Image
                      src={driveLh3FullDisplayUrl(image.id)}
                      alt={buildMatchPhotoAltFromFilename(image.name)}
                      fill
                      unoptimized
                      className="object-cover object-center transition duration-500 group-hover:scale-[1.04]"
                      sizes="(max-width: 640px) 50vw, (max-width: 1200px) 30vw, 320px"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/25" />
                    {index < 3 ? (
                      <span className="absolute left-2 top-2 rounded-full bg-[#1E3A9E]/90 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white backdrop-blur-sm sm:text-[11px]">
                        BEST {index + 1}
                      </span>
                    ) : null}
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                      ♥ {likesByPhoto[image.id] ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <div ref={galleryBrowseRef} className="scroll-mt-24" aria-hidden />

            <div className="mb-8 md:hidden space-y-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedDateTag("all");
                  setSelectedLocationTag("all");
                  setSelectedMomentTag("all");
                  setSelectedWithTag("all");
                }}
                className={`${FILTER_PILL_BASE} ${FILTER_PILL_INACTIVE}`}
              >
                전체 보기
              </button>

              <FilterDropdown
                label="DATE"
                selected={selectedDateTag}
                options={dropdownTags.date}
                groups={dateYearGroups}
                onSelect={setSelectedDateTag}
                allLabel="all"
                className="w-full"
                {...dateDropdownCountProps}
              />

              <FilterDropdown
                label="LOCATION"
                selected={selectedLocationTag}
                options={dropdownTags.location.map((tag) => ({
                  value: tag,
                  label: tag,
                }))}
                onSelect={setSelectedLocationTag}
                allLabel="all"
                className="w-full"
                {...locationDropdownCountProps}
              />

              <FilterDropdown
                label="WITH"
                selected={selectedWithTag}
                options={dropdownTags.with.map((tag) => ({
                  value: tag,
                  label: tag,
                }))}
                onSelect={setSelectedWithTag}
                allLabel="all"
                className="w-full"
                {...withDropdownCountProps}
              />

              <div className="flex gap-2 overflow-x-auto pb-1">
                <div className={`${FILTER_SECTION_LABEL} self-center`}>
                  Moment
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMomentTag("all")}
                  className={`${FILTER_PILL_BASE} ${
                    selectedMomentTag === "all"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  all
                </button>
                {dropdownTags.moment.map((tag) => (
                  <button
                    key={`m-moment-${tag}`}
                    type="button"
                    onClick={() => setSelectedMomentTag(tag)}
                    className={`${FILTER_PILL_BASE} ${
                      selectedMomentTag === tag
                        ? FILTER_PILL_ACTIVE
                        : FILTER_PILL_INACTIVE
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div ref={sortAnchorMobileRef} className="flex gap-2 overflow-x-auto pb-1">
                <div className={`${FILTER_SECTION_LABEL} self-center`}>
                  Sort
                </div>
                <button
                  type="button"
                  onClick={() => setSortOrder("latest")}
                  className={`${FILTER_PILL_BASE} ${
                    sortOrder === "latest"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  최신순
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder("oldest")}
                  className={`${FILTER_PILL_BASE} ${
                    sortOrder === "oldest"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  오래된 순
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder("popular")}
                  className={`${FILTER_PILL_BASE} ${
                    sortOrder === "popular"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  인기순
                </button>
              </div>
            </div>

            <div className="mb-8 hidden md:block space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDateTag("all");
                    setSelectedLocationTag("all");
                    setSelectedMomentTag("all");
                    setSelectedWithTag("all");
                  }}
                  className={`${FILTER_PILL_BASE} ${FILTER_PILL_INACTIVE}`}
                >
                  전체 보기
                </button>
                <FilterDropdown
                  label="DATE"
                  selected={selectedDateTag}
                  options={dropdownTags.date}
                  groups={dateYearGroups}
                  onSelect={setSelectedDateTag}
                  allLabel="all"
                  className="w-[22rem]"
                  {...dateDropdownCountProps}
                />
                <FilterDropdown
                  label="LOCATION"
                  selected={selectedLocationTag}
                  options={dropdownTags.location.map((tag) => ({
                    value: tag,
                    label: tag,
                  }))}
                  onSelect={setSelectedLocationTag}
                  allLabel="all"
                  className="w-[13rem]"
                  {...locationDropdownCountProps}
                />
                <FilterDropdown
                  label="WITH"
                  selected={selectedWithTag}
                  options={dropdownTags.with.map((tag) => ({
                    value: tag,
                    label: tag,
                  }))}
                  onSelect={setSelectedWithTag}
                  allLabel="all"
                  className="w-[12rem]"
                  {...withDropdownCountProps}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className={FILTER_SECTION_LABEL}>Moment</span>
                <button
                  type="button"
                  onClick={() => setSelectedMomentTag("all")}
                  className={`${FILTER_PILL_BASE} ${
                    selectedMomentTag === "all"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  all
                </button>
                {dropdownTags.moment.map((tag) => (
                  <button
                    key={`d-moment-${tag}`}
                    type="button"
                    onClick={() => setSelectedMomentTag(tag)}
                    className={`${FILTER_PILL_BASE} ${
                      selectedMomentTag === tag
                        ? FILTER_PILL_ACTIVE
                        : FILTER_PILL_INACTIVE
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div ref={sortAnchorDesktopRef} className="flex flex-wrap items-center gap-2.5">
                <span className={FILTER_SECTION_LABEL}>Sort</span>
                <button
                  type="button"
                  onClick={() => setSortOrder("latest")}
                  className={`${FILTER_PILL_BASE} ${
                    sortOrder === "latest"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  최신순
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder("oldest")}
                  className={`${FILTER_PILL_BASE} ${
                    sortOrder === "oldest"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  오래된 순
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder("popular")}
                  className={`${FILTER_PILL_BASE} ${
                    sortOrder === "popular"
                      ? FILTER_PILL_ACTIVE
                      : FILTER_PILL_INACTIVE
                  }`}
                >
                  인기순
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {viewMode === "grid" ? (
                <motion.section
                  key="gallery-grid"
                  ref={gridListRef}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                  className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8"
                >
                  {visibleGalleryImages.map((image) => (
                    <article
                      key={image.id}
                      id={`photo-${image.id}`}
                      className="mb-0"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const idx = sortedFilteredImages.findIndex(
                            (img) => img.id === image.id
                          );
                          if (idx >= 0) setLightboxIndex(idx);
                        }}
                        className="relative block w-full overflow-hidden rounded-sm bg-zinc-100 aspect-[2/3]"
                      >
                        <PhotoGridThumbnail
                          image={image}
                          sizes={PHOTO_GRID_THUMB_SIZES_COMPACT}
                        />
                        <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/55 px-1 py-0.5 text-[9px] font-medium text-white tabular-nums">
                          ♥{likesByPhoto[image.id] ?? 0}
                        </span>
                      </button>
                    </article>
                  ))}
                  {visibleCount < filteredTotal ? (
                    <div
                      ref={loadMoreRef}
                      className="col-span-full min-h-12 shrink-0"
                      aria-hidden
                    />
                  ) : null}
                </motion.section>
              ) : (
                <motion.section
                  key="gallery-feed"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                  className="flex flex-col gap-14 sm:gap-16"
                  onClick={handleFeedShareDelegation}
                >
                  <GalleryFeedScrollOrchestrator
                    scrollSession={feedScrollSession}
                    scrollTargetRef={feedScrollTargetIdRef}
                    onScrollPriorityClear={() => setFeedScrollPriorityId(null)}
                  />
                  <p className="mx-auto mb-6 max-w-4xl rounded-xl border border-[#00287A]/15 bg-[#00287A]/[0.04] px-3 py-2 text-center text-[11px] leading-snug text-[#00287A]/80">
                    피드 모드: 더 큰 해상도(1400px)로 미리보기합니다. 모바일 데이터 사용량이 늘 수 있어요.
                  </p>
                  {visibleGalleryImages.map((image) => (
                    <article
                      key={image.id}
                      id={`photo-${image.id}`}
                      className="scroll-mt-28"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxIndex(
                            sortedFilteredImages.findIndex(
                              (img) => img.id === image.id
                            )
                          )
                        }
                        className="relative mx-auto block w-full max-w-4xl overflow-hidden rounded-lg bg-zinc-100"
                        style={{
                          aspectRatio: `${image.width} / ${image.height}`,
                        }}
                      >
                        <Image
                          src={feedListImageUrl(image)}
                          alt={buildMatchPhotoAltFromFilename(image.name)}
                          fill
                          unoptimized
                          className="object-contain"
                          sizes="(max-width: 1024px) 92vw, 896px"
                          quality={82}
                          priority={image.id === feedScrollPriorityId}
                          placeholder="blur"
                          blurDataURL={THUMB_BLUR_DATA_URL}
                        />
                      </button>

                      <div className="mx-auto mt-3 flex max-w-4xl items-center justify-between gap-2 px-1">
                        <button
                          type="button"
                          onClick={() => handleLike(image.id)}
                          disabled={Boolean(likingByPhoto[image.id])}
                          className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          ♥ {likesByPhoto[image.id] ?? 0}
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700 transition hover:bg-zinc-200"
                            aria-label={`Download ${image.name}`}
                            onClick={() => {
                              trackGaEvent("photo_download", {
                                location: "feed",
                                photo_id: image.id,
                              });
                              triggerPhotoDownload(image.downloadUrl);
                            }}
                          >
                            ↓ Download
                          </button>
                          <button
                            type="button"
                            data-photo-share={image.id}
                            className="inline-flex min-h-9 min-w-9 touch-manipulation items-center justify-center rounded-full bg-zinc-100 text-zinc-700 transition hover:bg-zinc-200"
                            aria-label="이 사진 공유 링크 복사"
                          >
                            <Share2 className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>
                      </div>

                      {image.tags.length > 0 ? (
                        <div className="mx-auto mt-2 flex max-w-4xl flex-wrap gap-2 px-1">
                          {image.tags.map((tag) => (
                            <button
                              key={`${image.id}-${tag}`}
                              type="button"
                              onClick={() => {
                                if (image.dateTag === tag) {
                                  applyTagToggle(image.folderName, "date");
                                }
                                if (image.locationTag === tag) {
                                  applyTagToggle(tag, "location");
                                }
                                if (image.momentTag === tag) {
                                  applyTagToggle(tag, "moment");
                                }
                                if (image.withTags.includes(tag)) {
                                  applyTagToggle(tag, "with");
                                }
                              }}
                              className={`${FILTER_PILL_BASE} ${
                                selectedLocationTag === tag ||
                                selectedMomentTag === tag ||
                                selectedWithTag === tag
                                  ? FILTER_PILL_ACTIVE
                                  : FILTER_PILL_INACTIVE
                              } lowercase text-[11px]`}
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  ))}
                  {visibleCount < filteredTotal ? (
                    <div
                      ref={loadMoreRef}
                      className="min-h-12 w-full shrink-0"
                      aria-hidden
                    />
                  ) : null}
                </motion.section>
              )}
            </AnimatePresence>
          </>
        ) : (
          <p className="text-sm text-zinc-500">
            No Google Drive images found. Check API key and folder ID in
            .env.local.
          </p>
        )}
      </main>

      <footer className="mt-20 border-t border-zinc-200/80 py-6 text-center text-xs text-zinc-500">
        Photography by Voto.
      </footer>

      <AnimatePresence>
        {guestbookModalOpen ? (
          <motion.div
            key="guestbook-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
          >
            <button
              type="button"
              aria-label="모달 닫기"
              className="absolute inset-0 bg-zinc-950/55 backdrop-blur-md"
              onClick={() => setGuestbookModalOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="guestbook-modal-title"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.98 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 flex max-h-[min(85dvh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950 text-zinc-100 shadow-2xl"
              onPointerDown={(event) => event.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-zinc-800/80 px-5 py-4">
                <h3
                  id="guestbook-modal-title"
                  className="text-lg font-medium tracking-wide"
                >
                  방명록
                </h3>
                <button
                  type="button"
                  onClick={() => setGuestbookModalOpen(false)}
                  aria-label="닫기"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                >
                  <span className="text-xl leading-none" aria-hidden>
                    ×
                  </span>
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
                <p className="text-sm text-zinc-400">
                  방명록을 남겨 주세요. 다인이를 위한 응원 메시지도 환영!
                </p>

                <form onSubmit={handleGuestbookSubmit} className="mt-5 space-y-3">
                  <input
                    type="text"
                    value={guestNickname}
                    onChange={(event) => setGuestNickname(event.target.value)}
                    placeholder="Nickname"
                    maxLength={NICKNAME_MAX_LENGTH}
                    className="min-h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
                  />
                  <div className="-mt-1 text-right text-[11px] text-zinc-500">
                    {guestNickname.length}/{NICKNAME_MAX_LENGTH}
                  </div>
                  <textarea
                    value={guestContent}
                    onChange={(event) => setGuestContent(event.target.value)}
                    placeholder="남기고 싶은 말"
                    maxLength={CONTENT_MAX_LENGTH}
                    rows={4}
                    className="min-h-28 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
                  />
                  <div className="-mt-1 text-right text-[11px] text-zinc-500">
                    {guestContent.length}/{CONTENT_MAX_LENGTH}
                  </div>
                  <input
                    type="password"
                    value={guestAdminPassword}
                    onChange={(event) => setGuestAdminPassword(event.target.value)}
                    placeholder="관리자 암호 (선택)"
                    className="min-h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
                  />
                  {guestbookError ? (
                    <p className="text-xs text-rose-400">{guestbookError}</p>
                  ) : null}
                  <button
                    type="submit"
                    disabled={guestSubmitting}
                    className="min-h-11 rounded-full bg-white/90 px-5 text-sm font-medium text-zinc-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {guestSubmitting ? "남기는 중..." : "남기기"}
                  </button>
                </form>

                <div className="mt-6 space-y-3">
                  <AnimatePresence initial={false}>
                    {threadedGuestbookEntries.map(({ parent, replies }) => (
                      <motion.article
                        key={parent.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.25 }}
                        className={`rounded-xl border px-4 py-3 ${
                          parent.is_admin
                            ? "border-sky-400/40 bg-sky-500/10"
                            : "border-zinc-800 bg-zinc-900/80"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-medium text-zinc-100">
                            {parent.nickname}
                            {parent.is_admin ? (
                              <span className="ml-2 inline-flex items-center rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                                [voto]
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {new Date(parent.created_at).toLocaleString("ko-KR", {
                              month: "2-digit",
                              day: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">
                          {parent.content}
                        </p>
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveReplyParentId((prev) =>
                                prev === parent.id ? null : parent.id
                              )
                            }
                            className="rounded-full border border-zinc-700 px-3 py-1 text-[11px] text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
                          >
                            답글
                          </button>
                        </div>

                        {activeReplyParentId === parent.id ? (
                          <form
                            onSubmit={(event) => void handleReplySubmit(parent.id, event)}
                            className="mt-3 space-y-2 rounded-lg border border-zinc-800/90 bg-zinc-950/70 p-3"
                          >
                            <input
                              type="text"
                              value={replyDraftByParent[parent.id]?.nickname ?? ""}
                              onChange={(event) =>
                                setReplyDraftByParent((prev) => ({
                                  ...prev,
                                  [parent.id]: {
                                    nickname: event.target.value,
                                    content: prev[parent.id]?.content ?? "",
                                    adminPassword:
                                      prev[parent.id]?.adminPassword ?? "",
                                  },
                                }))
                              }
                              placeholder="Reply nickname"
                              maxLength={NICKNAME_MAX_LENGTH}
                              className="min-h-10 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
                            />
                            <textarea
                              value={replyDraftByParent[parent.id]?.content ?? ""}
                              onChange={(event) =>
                                setReplyDraftByParent((prev) => ({
                                  ...prev,
                                  [parent.id]: {
                                    nickname: prev[parent.id]?.nickname ?? "",
                                    content: event.target.value,
                                    adminPassword:
                                      prev[parent.id]?.adminPassword ?? "",
                                  },
                                }))
                              }
                              placeholder="답글을 입력하세요..."
                              maxLength={CONTENT_MAX_LENGTH}
                              rows={3}
                              className="min-h-20 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
                            />
                            <input
                              type="password"
                              value={replyDraftByParent[parent.id]?.adminPassword ?? ""}
                              onChange={(event) =>
                                setReplyDraftByParent((prev) => ({
                                  ...prev,
                                  [parent.id]: {
                                    nickname: prev[parent.id]?.nickname ?? "",
                                    content: prev[parent.id]?.content ?? "",
                                    adminPassword: event.target.value,
                                  },
                                }))
                              }
                              placeholder="관리자 암호 (선택)"
                              className="min-h-10 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
                            />
                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={Boolean(replySubmittingByParent[parent.id])}
                                className="min-h-9 rounded-full bg-white/90 px-4 text-xs font-medium text-zinc-900 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {replySubmittingByParent[parent.id]
                                  ? "등록 중..."
                                  : "답글 등록"}
                              </button>
                            </div>
                          </form>
                        ) : null}

                        {replies.length > 0 ? (
                          <div className="mt-3 space-y-2">
                            {replies.map((reply) => (
                              <div
                                key={reply.id}
                                className={`ml-4 rounded-lg border px-3 py-2 ${
                                  reply.is_admin
                                    ? "border-sky-400/35 bg-sky-500/10"
                                    : "border-zinc-800/80 bg-zinc-950/55"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-xs font-medium text-zinc-200">
                                    {reply.nickname}
                                    {reply.is_admin ? (
                                      <span className="ml-1.5 inline-flex items-center rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">
                                        [voto]
                                      </span>
                                    ) : null}
                                  </p>
                                  <p className="text-[10px] text-zinc-500">
                                    {new Date(reply.created_at).toLocaleString("ko-KR", {
                                      month: "2-digit",
                                      day: "2-digit",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </p>
                                </div>
                                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                                  {reply.content}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </motion.article>
                    ))}
                  </AnimatePresence>
                  {threadedGuestbookEntries.length === 0 ? (
                    <p className="text-sm text-zinc-500">
                      Be the first to leave a message.
                    </p>
                  ) : null}
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {photoDetailModalImage ? (
        <PhotoDetailModal image={photoDetailModalImage} onClose={closePhotoDetailModal} />
      ) : null}

      <Lightbox
        open={lightboxIndex >= 0 && !photoDetailModalImage}
        close={closeGalleryLightbox}
        index={lightboxIndex}
        on={{
          view: ({ index }) => setLightboxIndex(index),
        }}
        plugins={[Zoom]}
        zoom={{ maxZoomPixelRatio: 3, zoomInMultiplier: 2 }}
        slides={sortedFilteredImages.map((image) => ({
          src: driveLh3FullDisplayUrl(image.id),
          alt: image.name,
          width: image.width,
          height: image.height,
          story: image.story,
          downloadUrl: image.downloadUrl,
        }))}
        styles={{
          container: { backgroundColor: "rgba(0, 0, 0, 0.92)" },
          button: { color: "#ffffff", filter: "drop-shadow(0 1px 4px rgba(0,0,0,0.5))" },
        }}
        render={{
          slide: ({ slide }) => {
            const currentImage = sortedFilteredImages[lightboxIndex];
            return (
              <div className="relative h-full w-full">
                <Image
                  src={slide.src}
                  alt={
                    buildMatchPhotoAltFromFilename(
                      currentImage?.name || slide.alt || "김다인 경기 사진"
                    )
                  }
                  fill
                  unoptimized
                  className="object-contain"
                  sizes="(max-width: 768px) 100vw, (max-width: 1280px) min(92vw, 960px), 960px"
                  priority
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex max-h-[min(48vh,22rem)] flex-col justify-end sm:max-h-[min(42vh,20rem)]">
                  {(slide as { story?: string }).story ? (
                    <div className="pointer-events-auto min-h-0 shrink overflow-y-auto border-t border-white/10 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-4 pb-2 pt-4 text-left text-zinc-100 sm:px-6">
                      <p className="text-[11px] uppercase tracking-[0.16em] text-zinc-300">
                        Author&apos;s Note
                      </p>
                      <p className="mt-2 line-clamp-6 max-w-3xl text-sm leading-relaxed text-zinc-100/95 sm:line-clamp-none sm:text-[15px]">
                        {(slide as { story?: string }).story}
                      </p>
                    </div>
                  ) : null}
                  <div className="pointer-events-auto shrink-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-5">
                    <div className="flex w-full flex-col gap-2 md:flex-row md:items-end md:justify-between md:gap-3">
                      <div className="min-w-0 w-full flex-1 text-left md:w-auto">
                        {currentImage
                          ? (() => {
                              const filterTags = [
                                currentImage.scheduleDisplay || currentImage.folderName,
                                currentImage.locationTag,
                                ...currentImage.withTags,
                              ].filter(Boolean);
                              if (filterTags.length === 0) return null;
                              return (
                                <div className="flex flex-wrap gap-1.5">
                                  {filterTags.map((tag) => (
                                    <button
                                      key={tag}
                                      type="button"
                                      onClick={() => {
                                        if (tag === (currentImage.scheduleDisplay || currentImage.folderName)) {
                                          setSelectedDateTag(currentImage.folderName);
                                        } else if (tag === currentImage.locationTag) {
                                          setSelectedLocationTag(tag as string);
                                        } else if (currentImage.withTags.includes(tag as string)) {
                                          setSelectedWithTag(tag as string);
                                        }
                                        setViewMode("grid");
                                        setVisibleCount(
                                          Math.min(GRID_INITIAL_LOAD, filteredTotal || GRID_INITIAL_LOAD)
                                        );
                                        closeGalleryLightbox();
                                      }}
                                      className="max-w-full truncate rounded-full bg-black/60 px-2.5 py-1 text-left text-[11px] text-white transition hover:bg-black/75"
                                    >
                                      {tag}
                                    </button>
                                  ))}
                                </div>
                              );
                            })()
                          : null}
                      </div>
                      <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 md:w-auto md:justify-end">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (currentImage) void handleLike(currentImage.id);
                          }}
                          disabled={Boolean(currentImage && likingByPhoto[currentImage.id])}
                          className="rounded-full bg-black/60 px-3 py-1.5 text-xs text-white transition hover:bg-black/75 disabled:opacity-60"
                          aria-label="좋아요"
                        >
                          <Heart className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                          {currentImage ? (likesByPhoto[currentImage.id] ?? 0) : 0}
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (currentImage) void copyPhotoShareLink(currentImage.id);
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
                              location: "lightbox",
                              photo_id: currentImage?.id ?? "",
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

      <style jsx global>{`
        .swiper-pagination-bullet {
          width: 7px;
          height: 7px;
          background: rgba(255, 255, 255, 0.6);
          opacity: 1;
        }
        .swiper-pagination-bullet-active {
          background: #ffffff;
        }
        .hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}</style>

      <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-5 z-40 flex flex-col items-end gap-4 sm:bottom-5">
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="Scroll to top"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white/70 text-lg text-zinc-800 shadow-md backdrop-blur-md transition hover:bg-white/85"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={handleViewModeToggle}
          aria-label={
            viewMode === "feed" ? "모아 보기로 전환" : "크게 보기로 전환"
          }
          className="flex h-11 w-11 items-center justify-center rounded-full border border-[#b18f00] bg-[#FFD200] text-black shadow-[0_8px_14px_rgba(0,0,0,0.18)] backdrop-blur-md transition duration-150 active:scale-95"
        >
          {viewMode === "feed" ? (
            <LayoutGrid className="h-4.5 w-4.5" aria-hidden />
          ) : (
            <StretchHorizontal className="h-4.5 w-4.5" aria-hidden />
          )}
        </button>
      </div>

      <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-5 z-40 flex flex-col items-start gap-3 sm:bottom-5">
        <Link
          href="/photo"
          aria-label="다인네컷"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white/55 text-zinc-800 shadow-md backdrop-blur-md transition hover:bg-white/75"
        >
          <Camera className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
        </Link>
        <div ref={shareWrapRef} className="relative flex flex-col items-start">
          <AnimatePresence>
            {shareMenuOpen ? (
              <motion.div
                key="share-submenu"
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.96 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="absolute bottom-full left-0 mb-2 flex w-[15.5rem] flex-col gap-1 rounded-2xl border border-white/40 bg-white/55 p-2 shadow-lg backdrop-blur-md"
                role="menu"
                aria-label="공유 메뉴"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleTwitterShare}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-zinc-800 transition hover:bg-white/60"
                >
                  <Twitter className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  트위터 / X
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleCopyPageLink()}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-zinc-800 transition hover:bg-white/60"
                >
                  <Link2 className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  링크 복사
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleInstagramShare()}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-zinc-800 transition hover:bg-white/60"
                >
                  <Instagram
                    className="h-[18px] w-[18px] shrink-0"
                    aria-hidden
                  />
                  인스타그램
                </button>
              </motion.div>
            ) : null}
          </AnimatePresence>
          <button
            type="button"
            onClick={() => setShareMenuOpen((open) => !open)}
            aria-expanded={shareMenuOpen}
            aria-haspopup="menu"
            aria-label="공유하기"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white/55 text-zinc-800 shadow-md backdrop-blur-md transition hover:bg-white/75"
          >
            <Share2 className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {shareToast ? (
          <motion.div
            key={shareToast}
            role="status"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-[calc(13.25rem+env(safe-area-inset-bottom))] left-5 z-[60] max-w-[min(calc(100vw-2.5rem),22rem)] rounded-2xl border border-white/45 bg-zinc-950/82 px-4 py-3.5 text-left text-[13px] font-medium leading-snug text-white shadow-xl backdrop-blur-md sm:bottom-[9rem]"
          >
            {shareToast}
          </motion.div>
        ) : null}
      </AnimatePresence>
      </div>
    </>
  );
}
