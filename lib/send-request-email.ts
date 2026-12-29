/** Resend REST API 로 사진 신청자에게 알림 메일 발송 (SDK 없이 fetch) */

export type RequestEmailKind = "uploaded" | "newyear";

type SendArgs = {
  to: string;
  player: string;
  kind: RequestEmailKind;
};

const SITE = "https://www.daeni.kr";
const VOTO_URL = `${SITE}/voto`;

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** 종류별 제목 + 본문(HTML/텍스트) */
function buildContent(kind: RequestEmailKind, player: string) {
  const p = esc(player);
  if (kind === "uploaded") {
    return {
      subject: `📸 신청하신 ${player} 사진이 올라왔어요! | DAENI.KR`,
      text:
        `안녕하세요! 신청해 주셔서 고마워요 :)\n\n` +
        `요청하신 ${player} 선수 사진을 올렸어요.\n` +
        `아래 링크에서 확인하고 다운로드할 수 있어요.\n\n` +
        `${VOTO_URL}\n\n` +
        `앞으로도 좋은 사진 많이 찍어 올릴게요. 고마워요!\n— DAENI.KR`,
      html: `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;max-width:480px;margin:0 auto;padding:28px 24px;color:#1a1a1a;">
  <p style="font-size:15px;line-height:1.7;margin:0 0 16px;">안녕하세요! 신청해 주셔서 고마워요 😊</p>
  <p style="font-size:15px;line-height:1.7;margin:0 0 16px;">
    요청하신 <strong>${p}</strong> 선수 사진을 올렸어요.<br/>
    아래 버튼에서 확인하고 다운로드할 수 있어요.
  </p>
  <p style="margin:24px 0;">
    <a href="${VOTO_URL}" style="display:inline-block;background:#f5b301;color:#000;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:15px;">📸 사진 보러 가기</a>
  </p>
  <p style="font-size:13px;line-height:1.7;color:#666;margin:0;">앞으로도 좋은 사진 많이 찍어 올릴게요. 고마워요!<br/>— DAENI.KR</p>
</div>`,
    };
  }
  // newyear
  return {
    subject: `🎉 신청해 주셔서 고마워요! Happy 2027 | DAENI.KR`,
    text:
      `안녕하세요! ${player} 선수 사진을 신청해 주셔서 고마워요 :)\n\n` +
      `아직 올려드릴 사진이 없네요 ㅠㅠ\n` +
      `다음 직관 때 꼭 예쁘게 찍어서 올릴게요!\n\n` +
      `2027년에도 우리 선수들 많이 응원해 주세요.\n` +
      `Happy 2027! 🎊\n\n` +
      `${VOTO_URL}\n— DAENI.KR`,
    html: `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;max-width:480px;margin:0 auto;padding:28px 24px;color:#1a1a1a;">
  <p style="font-size:15px;line-height:1.7;margin:0 0 16px;">안녕하세요! <strong>${p}</strong> 선수 사진을 신청해 주셔서 고마워요 😊</p>
  <p style="font-size:15px;line-height:1.7;margin:0 0 16px;">
    아직 올려드릴 사진이 없네요 ㅠㅠ<br/>
    다음 직관 때 꼭 예쁘게 찍어서 올릴게요!
  </p>
  <p style="font-size:17px;font-weight:700;line-height:1.6;margin:22px 0;text-align:center;">
    2027년에도 많이 응원해 주세요 🎊<br/>Happy 2027!
  </p>
  <p style="margin:24px 0;text-align:center;">
    <a href="${VOTO_URL}" style="display:inline-block;background:#f5b301;color:#000;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:15px;">배구사진 보러 가기</a>
  </p>
  <p style="font-size:13px;line-height:1.7;color:#666;margin:0;text-align:center;">— DAENI.KR</p>
</div>`,
  };
}

/** 발송. 성공 true. 실패 시 이유 문자열. */
export async function sendRequestEmail(
  args: SendArgs
): Promise<{ ok: true } | { ok: false; error: string }> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM ?? "").trim();
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY 미설정" };
  if (!from) return { ok: false, error: "RESEND_FROM 미설정" };

  const { subject, html, text } = buildContent(args.kind, args.player);

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [args.to],
        subject,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("[resend] send failed:", res.status, body);
      return { ok: false, error: `resend ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error("[resend] send threw:", err);
    return { ok: false, error: "send_threw" };
  }
}
