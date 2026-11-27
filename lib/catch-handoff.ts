// 판별 결과 → 일지 기록으로 넘겨주는 값 (/identify → /log/new). 브라우저에서만 사용.
//
// 사진·어종·AI 결과·EXIF를 sessionStorage(이 탭에서만 유지)에 잠깐 맡겨 두고,
// /log/new?h=<번호> 로 이동하면 기록 화면이 그 번호로 꺼내 씀.
//  - 사진을 다시 올리거나 AI 판별을 다시 부를 필요가 없음 (API 비용 절약)
//  - 새로고침해도 같은 탭이면 그대로 남아 있음. 저장을 마치면 지움
//  - sessionStorage가 가득 차서 못 쓰면 메모리에만 들고 있음 (화면 이동은 되지만 새로고침하면 사라짐)

import type { IdentifyResult } from "@/lib/identify-types";

const STORAGE_KEY = "fishlog:catch-handoff";

export type CatchHandoff = {
  id: string; // 주소의 ?h= 값과 맞춰 보는 번호
  photoDataUrl: string; // 1024px로 줄인 사진 ("data:image/jpeg;base64,...")
  speciesId: string; // 확정된 어종 (후보에서 고른 경우 그 어종)
  aiConfidence: number | null; // 그 어종의 AI 확신도
  aiResult: IdentifyResult; // AI 판별 결과 (기록 화면에서 후보를 다시 보여 주고, 어종을 바꾸면 확신도를 다시 찾음)
  takenAt: string | null; // 사진 EXIF 촬영 시각 (ISO 문자열)
  gps: { lat: number; lng: number } | null; // 사진 EXIF GPS
};

let memoryCopy: CatchHandoff | null = null;

/** 넘겨줄 값 맡기기 → 번호 돌려줌 */
export function saveHandoff(data: Omit<CatchHandoff, "id">): string {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const handoff: CatchHandoff = { id, ...data };
  memoryCopy = handoff;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(handoff));
  } catch (error) {
    console.warn("[handoff] sessionStorage에 저장하지 못해 메모리에만 보관해요:", error);
  }
  return id;
}

/** 번호로 꺼내기 (없거나 번호가 다르면 null) */
export function readHandoff(id: string): CatchHandoff | null {
  if (memoryCopy?.id === id) return memoryCopy;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as CatchHandoff) : null;
    return parsed?.id === id && parsed.photoDataUrl?.startsWith("data:image/") ? parsed : null;
  } catch {
    return null;
  }
}

/** 기록을 저장한 뒤 지우기 */
export function clearHandoff(): void {
  memoryCopy = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시
  }
}
