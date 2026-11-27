// 선상낚시 출항지(data/harbors.json) 데이터와 "가까운 출항지 찾기".

import rawData from "@/data/harbors.json";
import { haversineKm, type LatLng } from "@/lib/geo";

export type Harbor = {
  id: string;
  name: string;
  region: string;
  lat: number; // 카카오 키워드 검색으로 보정한 항구 좌표
  lng: number;
  sea: string;
  species: string[]; // 이 항구에서 흔히 출조하는 어종 id
};

export const HARBORS: Harbor[] = (rawData as { harbors: Harbor[] }).harbors;

export type NearbyHarbor = {
  name: string;
  region: string;
  lat: number;
  lng: number;
  distanceKm: number;
  /** 이 항구 목록에 해당 어종이 있는지 (없으면 "선사에 확인" 안내) */
  hasSpecies: boolean;
};

/**
 * 포인트에서 가까운 출항지 찾기.
 * 해당 어종을 다루는 항구가 80km 안에 있으면 그중 가장 가까운 곳, 없으면 그냥 가장 가까운 항구.
 */
export function findNearestHarbor(point: LatLng, speciesId: string): NearbyHarbor | null {
  const withDistance = HARBORS.map((h) => ({ h, d: haversineKm(point, h) })).sort(
    (a, b) => a.d - b.d,
  );
  if (withDistance.length === 0) return null;

  const matching = withDistance.find((x) => x.h.species.includes(speciesId) && x.d <= 80);
  const pick = matching ?? withDistance[0];
  return {
    name: pick.h.name,
    region: pick.h.region,
    lat: pick.h.lat,
    lng: pick.h.lng,
    distanceKm: Math.round(pick.d),
    hasSpecies: pick.h.species.includes(speciesId),
  };
}
