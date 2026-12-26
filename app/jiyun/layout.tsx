import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../photo/photo-page.css";

export const metadata: Metadata = {
  title: "HAPPY JIYUN DAY 네컷",
  description: "HAPPY JIYUN DAY 네컷 부스",
  robots: { index: false, follow: false },
  openGraph: {
    title: "HAPPY JIYUN DAY 네컷",
    description: "HAPPY JIYUN DAY 네컷 부스",
    images: [{ url: "/frames/jiyun.png", width: 600, height: 1800 }],
  },
};

export default function JiyunLayout({ children }: { children: ReactNode }) {
  return children;
}
