import PhotoApp from "../photo/photo-app";
import { JIYUN_BOOTH_VARIANT } from "@/lib/booth-variants";

/** 외부 의뢰 「HAPPY JIYUN DAY」 네컷 부스 — 항상 행사 모드, 지윤 프레임만 */
export default function JiyunPage() {
  return <PhotoApp variant={JIYUN_BOOTH_VARIANT} />;
}
