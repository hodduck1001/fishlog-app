// 서버(/api/identify)와 화면(/identify)이 주고받는 데이터 모양을 한 곳에 정의.
// 양쪽이 같은 타입을 쓰니까, 한쪽만 바뀌어서 어긋나는 실수를 TypeScript가 잡아줍니다.

export type Candidate = {
  id: string; // species.json의 id (예: "flatfish")
  name_ko: string; // 한글 이름 (예: "넙치")
  confidence: number; // 0~1 사이 확신도
  reason: string; // AI가 그렇게 판단한 이유
};

/** 성공 응답 */
export type IdentifyResult = {
  is_fish: boolean;
  candidates: Candidate[]; // 확신도 높은 순, 최대 3개
  // 사진 속 같은 어종(1순위) 마릿수 추정 — 기록 화면의 "마릿수" 기본값 (물고기가 아니면 null)
  count_estimate: number | null; // 1 이상 정수
  count_confidence: number | null; // 0~1 (겹침·잘림·많음으로 세기 어려우면 낮음)
};

/** 실패 응답 */
export type IdentifyError = {
  error: string; // 사용자에게 그대로 보여줄 친절한 한국어 문구
};
