// 브라우저에서 /api/identify(어종 판별 서버)를 부르는 함수.
// 기능 1(/identify)과 기능 3(/log/new)이 같은 함수를 재사용합니다.

import type { IdentifyError, IdentifyResult } from "@/lib/identify-types";

/** 1순위 확신도가 이 값보다 낮으면 사용자가 후보 중에서 직접 고르게 함 */
export const CONFIDENCE_THRESHOLD = 0.6;

/** 사진(base64 JPEG)을 보내 판별 결과를 받음. 실패하면 친절한 문구를 담은 Error를 던짐 */
export async function requestIdentify(base64: string): Promise<IdentifyResult> {
  let res: Response;
  try {
    res = await fetch("/api/identify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: base64 }),
    });
  } catch {
    throw new Error("인터넷 연결을 확인하고 다시 시도해 주세요.");
  }

  const data: IdentifyResult | IdentifyError = await res.json().catch(() => ({
    error: "분석 중 문제가 생겼어요. 다시 시도해 주세요.",
  }));
  if (!res.ok || "error" in data) {
    throw new Error("error" in data ? data.error : "분석 중 문제가 생겼어요.");
  }
  return data;
}

/** 확신도가 충분히 높으면 1순위 id를, 아니면 null(사용자가 고르기)을 돌려줌 */
export function autoSelectId(result: IdentifyResult): string | null {
  const top = result.candidates[0];
  if (result.is_fish && top && top.confidence >= CONFIDENCE_THRESHOLD) {
    return top.id;
  }
  return null;
}
