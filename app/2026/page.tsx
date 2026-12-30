import type { Metadata } from "next";
import { Recap2026Client } from "./recap-client";
import { SITE_URL, DEFAULT_OG_IMAGE_URL } from "@/lib/seo-metadata";

export const metadata: Metadata = {
  title: "2026 연말결산 | 다인이와 함께한 1년 | DAENI.KR",
  description:
    "김다인 선수의 2026년을 월별 사진으로 되돌아봐요. 995장의 순간, 53번의 경기 날.",
  alternates: { canonical: `${SITE_URL}/2026` },
  openGraph: {
    title: "2026 연말결산 — 다인이와 함께한 1년",
    description: "995장의 순간, 12달의 기록. 김다인 2026 연말결산.",
    url: `${SITE_URL}/2026`,
    type: "website",
    images: [{ url: DEFAULT_OG_IMAGE_URL }],
  },
};

export default function Recap2026Page() {
  return <Recap2026Client />;
}
