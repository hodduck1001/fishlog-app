// 포인트 순위 계산 (순수 계산 함수 — AI 없이 코드만으로 결정). 두 단계로 정함.
//
// [1차] rankSpots: 낚시지수 + 직선거리로 후보 추리기
//   점수 = 낚시지수 단계 × 20점  −  직선거리(km) ÷ 4
//   예) "좋음"(4단계, 80점)인데 40km → 80 − 10 = 70점
//       "매우좋음"(5단계, 100점)인데 160km → 100 − 40 = 60점  → 가까운 "좋음"이 더 위
//   위치를 모르거나 "위치 상관없음"이면 거리 감점 없이 지수만으로 정렬.
//   이동 조건(예: 1시간 이내)이 있으면 조건을 지킬 수 없는 먼 곳은 여기서 미리 뺌.
//
// [2차] rerankByDrive: 후보들의 이동 정보(카카오 길찾기)로 최종 순위
//   점수 = 낚시지수 단계 × 20점  −  걸리는 시간(분) ÷ 3
//   즉 "지수 한 단계 차이 = 1시간 차이"로 보고 균형을 맞춤.
//   섬 포인트는 차 시간 + 배 시간(추정)으로 비교.
//   갈 방법을 못 찾은 곳·길찾기에 실패한 곳은 그 뒤로 보냄.

import type { Species } from "@/lib/species";
import type { IndexSlot } from "@/lib/fishing-index";
import { haversineKm, type LatLng } from "@/lib/geo";
import { getTravel } from "@/lib/travel";
import type { DriveInfo, TimePreference } from "@/lib/spots-types";

const POINTS_PER_GRADE = 20;
const KM_PER_POINT = 4; // 1차: 직선 4km = 1점
const MINUTES_PER_POINT = 3; // 2차: 3분 = 1점 (60분 = 20점 = 지수 한 단계)

/** API 어종 이름이 이 어종인지 ("광어", "넙치", "넙치(광어)" 모두 넙치로 인정) */
export function isSameSpecies(fishName: string, species: Species): boolean {
  const names = new Set([species.name_ko, ...species.aliases].map((n) => n.replace(/\s/g, "")));
  // 괄호·쉼표·공백 등으로 나눠서 한 조각이라도 이름과 같으면 같은 어종
  return fishName
    .split(/[^가-힣A-Za-z]+/)
    .filter(Boolean)
    .some((token) => names.has(token));
}

/**
 * 예보 한 줄이 찾는 대상인지 판단해서, 맞으면 그 어종(species.json)을 돌려주는 함수.
 * 한 어종 / 아무 어종 / 개별 예보가 없는 어종(기타어종 지수)에 따라 recommend API가 다르게 만듦.
 */
export type FishMatcher = (slot: IndexSlot) => Species | null;

/**
 * 시간대 선호에 맞는 줄만. 데이터는 "오전"/"오후"/"일"(하루 전체)뿐이라
 * 밤낚시는 "오후"로 보고, "일"은 어떤 시간대 요청에도 맞는 것으로 봄
 */
function matchesTime(session: string, time: TimePreference): boolean {
  if (session === "일") return true;
  if (time === "morning") return session.includes("오전");
  if (time === "afternoon" || time === "night") return session.includes("오후");
  return true;
}

export type RankedSpot = IndexSlot & { species: Species; distanceKm: number | null; score: number };

export function rankSpots(options: {
  slots: IndexSlot[];
  match: FishMatcher;
  dates: string[];
  timeOfDay: TimePreference;
  location: LatLng | null; // null이면 거리 고려 안 함
  limit?: number;
  maxStraightKm?: number | null; // 이보다 먼 곳은 제외 (이동 조건)
}): { spots: RankedSpot[]; timeFallback: boolean } {
  const { slots, match, dates, timeOfDay, location, limit = 3, maxStraightKm = null } = options;

  // 1) 찾는 어종 + 요청 날짜만 (어종 정보를 붙여 둠)
  const forSpecies = slots.flatMap((s) => {
    if (!dates.includes(s.date)) return [];
    const species = match(s);
    return species ? [{ ...s, species }] : [];
  });

  // 2) 시간대 선호 적용 (맞는 게 하나도 없으면 시간대 무시)
  const byTime = forSpecies.filter((s) => matchesTime(s.session, timeOfDay));
  const candidates = byTime.length > 0 ? byTime : forSpecies;
  const timeFallback = byTime.length === 0 && forSpecies.length > 0 && timeOfDay !== "any";

  // 3) 점수 계산 (+ 이동 조건으로 너무 먼 곳 빼기)
  const scored: RankedSpot[] = candidates.flatMap((s) => {
    const distanceKm = location ? haversineKm(location, s) : null;
    if (distanceKm !== null && maxStraightKm !== null && distanceKm > maxStraightKm) return [];
    const score = s.gradeLevel * POINTS_PER_GRADE - (distanceKm ?? 0) / KM_PER_POINT;
    return [{ ...s, distanceKm: distanceKm === null ? null : Math.round(distanceKm), score }];
  });

  // 4) 같은 포인트는 가장 좋은 날짜·시간대·어종 하나만 남기기 (점수 같으면 더 이른 날짜)
  //    갯바위·선상을 둘 다 조회했을 때 같은 포인트가 두 번 나오지 않도록 포인트 이름으로 묶음
  const bestByPoint = new Map<string, RankedSpot>();
  for (const s of scored) {
    const key = s.pointName;
    const prev = bestByPoint.get(key);
    if (
      !prev ||
      s.score > prev.score ||
      (s.score === prev.score && `${s.date}${s.session}` < `${prev.date}${prev.session}`)
    ) {
      bestByPoint.set(key, s);
    }
  }

  // 5) 점수 높은 순으로 상위 limit곳
  const spots = [...bestByPoint.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  return { spots, timeFallback };
}

/** 2차 점수 (차로, 또는 차 + 배로 갈 수 있을 때만) */
function driveScore(spot: { gradeLevel: number; distanceKm: number | null; drive: DriveInfo | null }): number | null {
  if (spot.drive?.status !== "ok" && spot.drive?.status !== "island") return null;
  const travel = getTravel(spot.distanceKm, spot.drive);
  return travel ? spot.gradeLevel * POINTS_PER_GRADE - travel.minutes / MINUTES_PER_POINT : null;
}

/**
 * 2차 순위: 이동 시간을 반영해 최종 상위 limit곳.
 * 갈 수 있는 곳을 먼저(2차 점수 순), 나머지는 뒤에(1차 점수 순).
 */
export function rerankByDrive<
  T extends { gradeLevel: number; score: number; distanceKm: number | null; drive: DriveInfo | null },
>(spots: T[], limit = 3): T[] {
  return [...spots]
    .sort((a, b) => {
      const da = driveScore(a);
      const db = driveScore(b);
      if (da !== null && db !== null) return db - da;
      if (da !== null) return -1; // 갈 수 있는 a가 앞
      if (db !== null) return 1;
      return b.score - a.score;
    })
    .slice(0, limit);
}
