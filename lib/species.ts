// 어종 데이터(data/species.json)를 불러오고, 그 모양(타입)을 정해 두는 파일.
// 서버(API 라우트)와 브라우저(결과 화면) 양쪽에서 같이 씁니다.

import rawData from "@/data/species.json";

/** 금어기 정보. 금어기가 없는 어종은 null */
export type ClosedSeason = {
  start: string | null; // "MM-DD" 형식 (예: "05-01")
  end: string | null;
  region_note: string | null; // 지역별 예외 등 참고 문구
  variable: boolean; // true면 고시에 따라 기간이 바뀜 → "확인 필요"
};

/** 포획금지체장. 규정이 없는 어종은 null */
export type MinSize = {
  value: number;
  unit: string; // "cm"
  measure: string; // "전장"(몸 전체 길이), "항문장" 등
  note: string | null;
};

export type Species = {
  id: string;
  name_ko: string;
  aliases: string[];
  scientific_name: string;
  category: string;
  id_features: string; // AI에게 알려줄 구별 특징
  eco: string;
  season: string;
  habitat: string;
  closed_season: ClosedSeason | null;
  min_size: MinSize | null;
  rig: { method: string; bait: string; hook: string; tip: string };
  rarity: number;
};

type SpeciesFile = {
  meta: {
    description: string;
    legal_source: string;
    legal_source_url: string;
    checked_at: string;
    notes: string[];
  };
  species: Species[];
};

const data = rawData as SpeciesFile;

/** 지원하는 15종 전체 목록 */
export const SPECIES: Species[] = data.species;

/** 법령 출처·확인일 등 메타 정보 */
export const SPECIES_META = data.meta;

/** id로 어종 하나 찾기 (없으면 undefined) */
export function getSpeciesById(id: string): Species | undefined {
  return SPECIES.find((s) => s.id === id);
}
