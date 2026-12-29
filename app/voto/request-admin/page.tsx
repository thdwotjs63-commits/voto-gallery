import type { Metadata } from "next";
import { RequestAdminClient } from "./admin-client";

export const metadata: Metadata = {
  title: "사진 신청 관리",
  robots: { index: false, follow: false },
};

export default function RequestAdminPage() {
  return (
    <div className="min-h-screen bg-[#0c0c0e] text-zinc-100">
      <RequestAdminClient />
    </div>
  );
}
