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
  /**
   * 제철 달 (1~12). 포인트 추천의 "지금 제철인지" 판정용.
   * species.json의 season_months를 그대로 씀. 그 칸이 없거나 비어 있는 어종만 season 문장에서 계산 (parseSeasonMonths)
   */
  season_months: number[];
  habitat: string;
  closed_season: ClosedSeason | null;
  min_size: MinSize | null;
  /** 수산자원관리법 외 별도 법적 주의사항 (예: 생태계교란 생물). 없는 어종은 필드 자체가 없음 */
  special_note?: string | null;
  /** rod: 추천 낚시대. " / "로 여러 개 (예: "선상 광어 다운샷대(1.9~2.2m) / 연안 루어는 쇼어지깅·농어 루어대") */
  rig: { method: string; bait: string; hook: string; tip: string; rod: string };
  rarity: number;
};

/**
 * species.json에 실제로 들어 있는 모양.
 * 50종 모두 season_months·rig.rod가 있지만, 새 어종을 추가할 때 빠져도 동작하게 선택 칸으로 둠
 */
type RawSpecies = Omit<Species, "season_months" | "rig"> & {
  season_months?: number[];
  rig: Omit<Species["rig"], "rod"> & { rod?: string };
};

type SpeciesFile = {
  meta: {
    description: string;
    legal_source: string;
    legal_source_url: string;
    checked_at: string;
    notes: string[];
  };
  species: RawSpecies[];
};

const data = rawData as SpeciesFile;

// 제철 달 계산용 표 (parseSeasonMonths — 파일 아래쪽)
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const isMonth = (m: number) => Number.isInteger(m) && m >= 1 && m <= 12;
/** 숫자 없이 계절 이름만 쓴 경우의 달 */
const SEASON_WORD_MONTHS: [string, number[]][] = [
  ["봄", [3, 4, 5]],
  ["여름", [6, 7, 8]],
  ["가을", [9, 10, 11]],
  ["겨울", [12, 1, 2]],
];

/** 지원하는 어종 전체 목록 (species.json에 추가하면 앱 전체에 자동 반영) */
export const SPECIES: Species[] = data.species.map((s) => ({
  ...s,
  // 1순위: species.json의 season_months / 없거나 빈 배열이면: season 문장에서 계산
  // (빈 배열을 그대로 쓰면 "제철인 달이 하나도 없음"이 되어 버리므로 계산으로 넘김)
  season_months: s.season_months?.length ? s.season_months : parseSeasonMonths(s.season),
  rig: { ...s.rig, rod: s.rig.rod ?? "" }, // rod 칸이 없는 어종은 빈 글자 (추천 낚시대 없음)
}));

/** 법령 출처·확인일 등 메타 정보 */
export const SPECIES_META = data.meta;

/** id로 어종 하나 찾기 (없으면 undefined) */
export function getSpeciesById(id: string): Species | undefined {
  return SPECIES.find((s) => s.id === id);
}

/**
 * 기록할 때 기본으로 보여줄 크기 칸.
 * species.json category가 "연체동물"(문어·주꾸미·오징어류)이면 "무게", 어류는 "길이"
 * (어종 이름이 아니라 category로 판단 → 새 연체동물을 추가해도 자동 적용)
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

/**
 * 추천 낚시대 rig.rod → 한 줄씩: "선상 우럭대(1.8~2.4m) / 연안 락피쉬 루어대(7~8ft)" → 2개
 * (rod는 쉼표가 아니라 " / "로 나눔 — "7~8ft, UL"처럼 괄호 안 쉼표가 있어서)
 */
export function splitRodOptions(text: string): string[] {
  return text
    .split(" / ")
    .map((s) => s.trim())
    .filter(Boolean);
}

// ── 갈치 크기 "지" ────────────────────────────────────────────────────
// 갈치는 길이(cm) 대신 몸통 폭을 손가락 개수로 잰 "지"로 크기를 말함 (2지, 2.5지, 3지 …)
// ⚠️ 법정 금지체장(항문장 18cm)과 "지"는 서로 바꿀 수 없음 → 방류 여부를 자동 판단하지 않고 안내 문구만

/** "지" 단위로 크기를 기록하는 어종 id */
const FINGER_SIZE_SPECIES_IDS = ["hairtail"]; // 갈치

export function usesFingerSize(species: Pick<Species, "id"> | undefined): boolean {
  return !!species && FINGER_SIZE_SPECIES_IDS.includes(species.id);
}

/** 크기(지) 고르기 버튼: 2지 ~ 6지, 0.5 단위 (그 밖의 값은 직접 입력) */
export const FINGER_SIZE_OPTIONS = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];

/** DB size_finger 허용 범위 (supabase/add-fishing-details.sql의 check와 같음) */
export const FINGER_SIZE_MAX = 10;

// ── 제철 달 계산 ──────────────────────────────────────────────────────
// (계산에 쓰는 표 ALL_MONTHS·SEASON_WORD_MONTHS는 SPECIES를 만들기 전에 있어야 해서 파일 위쪽에 둠)

/**
 * season 문장 → 제철 달 목록 (species.json에 season_months가 없을 때 씀)
 *  - "연중 …"                          → 1~12월
 *  - 쉼표로 나눈 조각마다
 *      "9~12월", "4월~11월", "11~4월"    → 그 범위 (11~4월처럼 해를 넘는 범위도 됨)
 *      숫자가 없으면 "봄·가을"            → 계절 이름으로 (괄호 속 설명은 빼고 봄 — "(산란기인 겨울은 금어기)" 같은 문구 때문)
 *  예) "가을~초겨울(9~12월) 최성기, 봄 산란기 전후" → 3·4·5·9·10·11·12월
 *  아무것도 못 읽으면 1~12월 (제철로 거르지 않음)
 */
export function parseSeasonMonths(season: string): number[] {
  if (season.includes("연중")) return ALL_MONTHS;
  const months = new Set<number>();
  for (const part of splitOptions(season)) {
    const ranges = [...part.matchAll(/(\d{1,2})\s*월?\s*~\s*(\d{1,2})\s*월/g)];
    if (ranges.length > 0) {
      for (const [, a, b] of ranges) {
        const end = Number(b);
        if (!isMonth(Number(a)) || !isMonth(end)) continue; // "13월" 같은 잘못된 숫자는 무시
        for (let m = Number(a); ; m = (m % 12) + 1) {
          months.add(m);
          if (m === end) break;
        }
      }
      continue;
    }
    const plain = part.replace(/\([^)]*\)/g, "");
    for (const [word, ms] of SEASON_WORD_MONTHS) {
      if (plain.includes(word)) ms.forEach((m) => months.add(m));
    }
  }
  return months.size > 0 ? [...months].sort((x, y) => x - y) : ALL_MONTHS;
}
