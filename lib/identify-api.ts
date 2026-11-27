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

// ── 마릿수 추정 안내 ─────────────────────────────────────────────────

/** 추정 마릿수가 이 이상이면 "많아서 정확하지 않을 수 있어요" */
export const MANY_FISH = 10;
/** 마릿수 확신도가 이보다 낮으면 직접 확인 안내 */
export const COUNT_CONFIDENCE_THRESHOLD = 0.6;

/** AI 추정 마릿수를 그대로 믿기 어려울 때 안내 문구 (믿을 만하면 null) */
export function countWarning(estimate: number | null, confidence: number | null): string | null {
  if (estimate === null) return null;
  if (estimate >= MANY_FISH) return "많아서 정확하지 않을 수 있어요. 직접 확인해 주세요";
  if (confidence !== null && confidence < COUNT_CONFIDENCE_THRESHOLD) {
    return "겹치거나 가려진 개체가 있어 정확하지 않을 수 있어요. 직접 확인해 주세요";
  }
  return null;
}
