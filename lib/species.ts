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
  /** 제철 달 (1~12). season 문장의 달을 코드가 판정할 수 있게 옮긴 값 (포인트 추천의 "지금 제철인지") */
  season_months: number[];
  habitat: string;
  closed_season: ClosedSeason | null;
  min_size: MinSize | null;
  /** 수산자원관리법 외 별도 법적 주의사항 (예: 생태계교란 생물). 없는 어종은 필드 자체가 없음 */
  special_note?: string | null;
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

/** 지원하는 어종 전체 목록 (species.json에 추가하면 앱 전체에 자동 반영) */
export const SPECIES: Species[] = data.species;

/** 법령 출처·확인일 등 메타 정보 */
export const SPECIES_META = data.meta;

/** id로 어종 하나 찾기 (없으면 undefined) */
export function getSpeciesById(id: string): Species | undefined {
  return SPECIES.find((s) => s.id === id);
}

/**
 * 기록할 때 기본으로 보여줄 크기 칸.
 * 문어·주꾸미·갑오징어처럼 몸길이를 재기 어려운 연체동물은 "무게", 어류는 "길이"
 */
export function getDefaultMeasure(species: Species | undefined): "length" | "weight" {
  return species?.category === "연체동물" ? "weight" : "length";
}

/**
 * "다운샷 채비(선상), 지그헤드 루어(연안)" → ["다운샷 채비(선상)", "지그헤드 루어(연안)"]
 * 괄호 안의 쉼표는 나누지 않습니다. 일지 기록 화면에서 채비·미끼 추천 버튼으로 씁니다.
 */
export function splitOptions(text: string): string[] {
  const result: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result.filter(Boolean);
}
