import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findStarPlayer } from "@/lib/star-players";
import { sortedEriLetters } from "@/lib/eri-letters";
import { EriLettersClient } from "./letters-client";

type LettersPageProps = {
  params: Promise<{ name: string }>;
};

// 날짜 기반 공개(publishAt)가 매 접속마다 반영되도록 동적 렌더
export const dynamic = "force-dynamic";

// 비공개 편지 공간 — 검색 노출 막기
export const metadata: Metadata = {
  title: "给你的信",
  robots: { index: false, follow: false },
};

export default async function StarLettersPage({ params }: LettersPageProps) {
  const { name: raw } = await params;
  const player = findStarPlayer(raw);
  // 현재는 Eri(薛翼枝) 전용 편지함만 운영한다.
  if (!player || player.slug !== "eri.xue") {
    notFound();
  }
  const letters = sortedEriLetters();
  return <EriLettersClient letters={letters} backHref={`/star/${player.slug}`} />;
}
