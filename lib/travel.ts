// 이동 시간·거리 계산과 "이동 조건"(예: 1시간 이내) 판단. 화면과 서버가 같이 쓰는 순수 함수.

import type { DriveInfo } from "@/lib/spots-types";

/** 배 이동 추정 속도 (km/h) — 실제 배편 시간은 선사·여객선 시간표 확인 */
export const SHIP_KMH = 25;

/**
 * 길찾기 결과가 없을 때(서버 오류 등) 쓰는 어림값: 직선 1km ≈ 차로 1.5분.
 * 2026-11-27 실측: 장거리는 1km당 1.0~1.2분, 가까운 곳·막히는 길은 1.6~2.5분
 */
const MIN_PER_STRAIGHT_KM = 1.5;

/** 직선으로 이보다 빨리 갈 수는 없다고 보는 속도 (조건에 맞을 수 없는 먼 곳을 미리 거를 때) */
const MAX_STRAIGHT_KMH = 100;

export type Travel = {
  minutes: number; // 걸리는 시간 (섬이면 차 + 배)
  km: number; // 이동 거리 (섬이면 차 + 해상)
  estimated: boolean; // 추정값이 섞였는지 (배 시간, 직선거리 어림)
};

export type TravelLimits = { minutes: number | null; km: number | null };

/** 포인트까지 이동 시간·거리. 갈 방법을 못 찾았으면 null */
export function getTravel(distanceKm: number | null, drive: DriveInfo | null): Travel | null {
  if (drive?.status === "ok") {
    return { minutes: drive.durationMin, km: drive.distanceKm, estimated: false };
  }
  if (drive?.status === "island") {
    return {
      minutes: drive.durationMin + drive.ship.estMinutes,
      km: Math.round(drive.distanceKm + drive.ship.seaKm),
      estimated: true,
    };
  }
  if (drive?.status === "no_car_route") return null; // 차와 배로 이어지는 길 없음
  if (distanceKm === null) return null;
  // 길찾기 실패·출발지 도로 없음 → 직선거리로 어림
  return { minutes: Math.round(distanceKm * MIN_PER_STRAIGHT_KM), km: distanceKm, estimated: true };
}

export function hasLimits(limits: TravelLimits): boolean {
  return limits.minutes !== null || limits.km !== null;
}

/** 이동 조건을 지키는지. 조건이 없으면 항상 true, 갈 방법을 모르면 false */
export function meetsLimits(travel: Travel | null, limits: TravelLimits): boolean {
  if (!hasLimits(limits)) return true;
  if (!travel) return false;
  if (limits.minutes !== null && travel.minutes > limits.minutes) return false;
  if (limits.km !== null && travel.km > limits.km) return false;
  return true;
}

/** 조건을 지킬 수 있는 최대 직선거리 (이보다 먼 곳은 길찾기 전에 제외) */
export function straightKmBound(limits: TravelLimits): number | null {
  const bounds = [
    limits.km,
    limits.minutes !== null ? (limits.minutes / 60) * MAX_STRAIGHT_KMH : null,
  ].filter((b): b is number => b !== null);
  return bounds.length > 0 ? Math.min(...bounds) : null;
}

/** 125 → "2시간 5분" */
export function formatDuration(min: number): string {
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

/** 조건 → "이동 1시간 이내" / "거리 30km 이내" / "이동 1시간·거리 30km 이내" (조건 없으면 null) */
export function formatLimit(limits: TravelLimits): string | null {
  const parts: string[] = [];
  if (limits.minutes !== null) parts.push(`이동 ${formatDuration(limits.minutes)}`);
  if (limits.km !== null) parts.push(`거리 ${limits.km}km`);
  return parts.length > 0 ? `${parts.join("·")} 이내` : null;
}
