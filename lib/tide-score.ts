// 날짜 점수 규칙: "그날 물때·물살이 이 어종에 맞는가" (순수 계산 — AI 없이 코드만)
// 낚시지수가 없는 바다 어종(주꾸미·갑오징어·문어 등)의 추천 날짜를 고를 때 씀.
//
// 점수 = 기본 50 + 물살 점수(0~35) + 물때 단계 가점(0~15)  → 50~100점
//
// ① 어종별 물살 선호 (일반적인 낚시 상식 기준 — 정답은 아니고 경향)
//    (2026-11-29 34종 개편 때 새 어종 16종도 같은 기준으로 추가 — 아래 SPECIES_PREFERENCE 표)
//    - weak  "약한 물살 선호": 주꾸미·갑오징어·참문어·조피볼락(우럭)·넙치(광어)·보구치·쥐노래미
//            바닥낚시 → 봉돌이 바닥에 붙어 있어야 하는데 물살이 세면 채비가 뜨고 흘러서 불리
//            → 조금(소조기) 전후 가점
//    - strong "물살 있는 날 선호": 감성돔·농어·돌돔·참돔·방어
//            조류가 있어야 먹이 활동이 활발하고 밑밥·미끼가 자연스럽게 흐름 (갯바위 감성돔·농어가 대표)
//            → 중간 물때(물살 세지는 중)~사리(대조기) 가점
//    - steady "물때 영향이 적은 회유어": 갈치·고등어·전갱이·삼치·볼락
//            무리 지어 다니고 수온·집어등·먹잇감 영향이 더 큼 → 보통 물살이 무난, 너무 센 날만 조금 감점
//
// ② 물살 점수 — 그날 실제 조차로 판정한 물살(lib/tide-forecast.ts)
//                  약함  보통  강함
//    weak            35    20     0
//    strong           0    25    35
//    steady          25    30    15
//    ※ 동해처럼 조차가 원래 작은 바다는 물살 차이가 거의 없어 모든 어종 '보통' 점수로 계산
//
// ③ 물때 단계 가점 — 음력 물때(lib/mulddae.ts)
//    weak  : 조금(소조기) 전후(음력 7~10일, 22~25일) +15
//    strong: 중간 물때(물살 세지는 중)·사리(대조기) 전후(음력 11~3일, 26~18일) +15
//    steady: 없음
//
// 최종 순위(recommend API): 출항지마다 가장 점수가 높은 날을 고르고,
//   출항지 점수 = 물때 점수 − 걸리는 시간(분) ÷ 3  (포인트 추천과 같은 기준: 1시간 = 20점)

import { PHASE_LABEL, type TidePhase } from "@/lib/mulddae";
import type { TideStrength } from "@/lib/spots-types";

type TidePreference = "weak" | "strong" | "steady";

/** species.json id → 물살 선호 (표에 없는 어종은 steady) */
const SPECIES_PREFERENCE: Record<string, TidePreference> = {
  "webfoot-octopus": "weak", // 주꾸미
  cuttlefish: "weak", // 갑오징어
  "common-octopus": "weak", // 참문어
  rockfish: "weak", // 조피볼락(우럭)
  flatfish: "weak", // 넙치(광어)
  "silver-croaker": "weak", // 보구치
  greenling: "weak", // 쥐노래미
  "black-seabream": "strong", // 감성돔
  seabass: "strong", // 농어
  "rock-bream": "strong", // 돌돔
  "red-seabream": "strong", // 참돔
  yellowtail: "strong", // 방어
  hairtail: "steady", // 갈치
  mackerel: "steady", // 고등어
  "horse-mackerel": "steady", // 전갱이
  "spanish-mackerel": "steady", // 삼치
  "black-rockfish": "steady", // 볼락
  // ── 2026-11-29 species.json 34종 개편 때 추가 (같은 기준: 바닥에서 잡는 정착성 → weak, 조류 타는 갯바위·대형 회유 → strong, 무리 회유 → steady)
  "marbled-flounder": "weak", // 문치가자미(도다리) — 바닥 원투·선상 가자미 채비
  "brown-sole": "weak", // 참가자미 — 바닥 선상 카드채비
  "brown-croaker": "weak", // 민어 — 서해 선상 바닥낚시
  "conger-eel": "weak", // 붕장어 — 바닥 원투 밤낚시
  "yellow-croaker": "weak", // 참조기 — 바닥 선상
  filefish: "weak", // 말쥐치 — 바닥층 선상
  scorpionfish: "weak", // 쏨뱅이 — 바위틈 구멍치기
  "fat-greenling": "weak", // 노래미 — 쥐노래미와 같은 바위틈 바닥낚시
  "pacific-cod": "weak", // 대구 — 깊은 바닥 선상 지깅
  "largescale-blackfish": "strong", // 벵에돔 — 갯바위 찌낚시, 조류와 밑밥 동조
  amberjack: "strong", // 부시리 — 방어처럼 조류 좋은 날 지깅·캐스팅
  "common-squid": "steady", // 살오징어 — 밤 집어등에 모이는 회유
  "bigfin-reef-squid": "steady", // 무늬오징어 — 에깅, 수온·먹잇감 영향이 큼
  mullet: "steady", // 숭어 — 무리 회유
  halfbeak: "steady", // 학꽁치 — 표층 무리 회유
  "gizzard-shad": "steady", // 전어 — 무리 회유
};

/** 기본 점수 (조석을 못 불러온 날도 이 점수로 봄) */
export const TIDE_SCORE_BASE = 50;
/** 출항지 순위에서 걸리는 시간 감점: 3분 = 1점 (60분 = 20점) */
export const TRAVEL_MINUTES_PER_POINT = 3;

const STRENGTH_POINTS: Record<TidePreference, Record<TideStrength, number>> = {
  weak: { 약함: 35, 보통: 20, 강함: 0 },
  strong: { 약함: 0, 보통: 25, 강함: 35 },
  steady: { 약함: 25, 보통: 30, 강함: 15 },
};

const PHASE_BONUS = 15;
const BONUS_PHASES: Record<TidePreference, TidePhase[]> = {
  weak: ["neap"],
  strong: ["rising", "spring"],
  steady: [],
};

/** 화면에 보여 줄 어종 낚시 스타일 (선상·연안 추천 모두에 쓰므로 "선상"을 붙이지 않음) */
const STYLE_LABEL: Record<TidePreference, string> = {
  weak: "바닥층 낚시",
  strong: "물살을 타는 낚시",
  steady: "회유어 낚시",
};

/** 이유 문장에 쓰는 물살 표기 (화면의 조석 상자 tide-box.tsx와 같은 말) */
const STRENGTH_TEXT: Record<TideStrength, string> = { 강함: "강한 편", 보통: "보통", 약함: "약한 편" };

export type TideScore = { score: number; reason: string };

/** 하루 물때·물살 → 점수와 이유 한 줄 */
export function scoreTideDay(
  speciesId: string,
  speciesName: string,
  day: { strength: TideStrength; phase: TidePhase; smallRange: boolean },
): TideScore {
  const pref = SPECIES_PREFERENCE[speciesId] ?? "steady";
  const strength: TideStrength = day.smallRange ? "보통" : day.strength;
  const bonus = BONUS_PHASES[pref].includes(day.phase) ? PHASE_BONUS : 0;
  const score = TIDE_SCORE_BASE + STRENGTH_POINTS[pref][strength] + bonus;

  // 이유 문장 (점수 계산과 무관한 표시 문구). 물살은 음력 물때와 따로 "같은 지점 앞으로 7일 중 상대 비교"라서
  // "조금(소조기) 전후 · 물살 강함"처럼 서로 반대로 읽히지 않게 기준을 붙여 씀
  const when = day.smallRange
    ? `${PHASE_LABEL[day.phase]} · 조차가 작은 바다라 물살 영향 적음`
    : `${PHASE_LABEL[day.phase]} · 물살 ${STRENGTH_TEXT[day.strength]}(앞으로 7일 기준)`;
  const verdict = score >= 85 ? "유리해요" : score >= 70 ? "무난해요" : "불리할 수 있어요";
  return { score, reason: `${when} → ${speciesName} ${STYLE_LABEL[pref]}에 ${verdict}` };
}
