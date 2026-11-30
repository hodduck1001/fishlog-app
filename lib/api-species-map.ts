// 바다낚시지수 API 어종명 ↔ species.json id 매칭표 (서버·화면 공용)
//
// 2026-11-27 갯바위·선상 전체 페이지를 조회해서 나온 어종명 전부 (자세한 조사 결과: docs/api-species-coverage.md)
//  - 갯바위·선상 모두 같은 8어종 + "기타어종" + "-"(예보 없음)
//  - API에 새 어종명이 생기면 여기에 한 줄 추가 (표에 없는 이름은 추천에 쓰지 않음)

import type { Species } from "@/lib/species";

/** API 어종명 → species.json id (null = 앱의 어종 목록에 없는 어종) */
export const API_FISH_TO_SPECIES_ID: Record<string, string | null> = {
  감성돔: "black-seabream",
  참돔: "red-seabream",
  돌돔: "rock-bream",
  농어: "seabass",
  우럭: "rockfish", // 조피볼락
  볼락: "black-rockfish",
  벵에돔: "largescale-blackfish", // 2026-11-29 species.json 34종 개편 때 추가돼 연결
  열기: "goldeye-rockfish", // 불볼락 (볼락 black-rockfish와는 다른 종). 2026-11-30 species.json 50종 확장 때 추가돼 연결
};

/** 특정 어종이 아닌 줄: "기타어종"(어종 구분 없는 지수), "-"(예보 없음) */
export const NON_SPECIES_FISH = ["기타어종", "-"];

/** 낚시지수가 있는 species.json 어종 id 목록 */
export const INDEX_SPECIES_IDS: string[] = Object.values(API_FISH_TO_SPECIES_ID).filter(
  (id): id is string => id !== null,
);

/** 화면 안내용: 앱에서 낚시지수로 추천할 수 있는 어종 (API 이름) */
export const INDEX_FISH_NAMES: string[] = Object.entries(API_FISH_TO_SPECIES_ID)
  .filter(([, id]) => id !== null)
  .map(([name]) => name);

/** API 어종명 → species.json id (표에 없거나 연결 안 되는 어종이면 null) */
export function speciesIdOfApiFish(fishName: string): string | null {
  return API_FISH_TO_SPECIES_ID[fishName.trim()] ?? null;
}

/** 이 어종의 낚시지수 예보가 있는지 */
export function hasFishingIndex(speciesId: string): boolean {
  return INDEX_SPECIES_IDS.includes(speciesId);
}

/** 민물 어종인지 (species.json category: "어류(민물)") */
export function isFreshwater(species: Species): boolean {
  return species.category.includes("민물");
}
