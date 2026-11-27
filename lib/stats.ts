// 일지 통계 계산 + 탭별 묶기. DB나 화면과 상관없는 "순수 계산" 함수만 모아 둔 파일입니다.
// (같은 입력이면 항상 같은 결과 → 테스트하기 쉽고, 발표 때 설명하기도 쉬움)
//
// /log 통계 화면 순서 (연도·월은 화면에서 골라 바꿈)
//  1. 연간 요약        computeYearSummary  (총 마릿수·어종 수·최다 어종·출조 일수·최대어)
//  2. 이번 달 통계      computeStats        (AI 월간 리포트도 이 값을 그대로 씀)
//  3. 월별 조과 추이    computeYearTrend    (고른 연도 1~12월)
//  4. 어종별 마릿수 표  computeSpeciesTable (어종 | 마릿수 | 최대 크기 | 주요 채비)
//  5. 포인트 랭킹      computeSpotRanking  (포인트, 없으면 시·군·구로 묶어 Top 5)

import type { Catch } from "@/lib/catches";
import {
  formatKstDate,
  formatMonthKey,
  shiftMonthKey,
  toKstDateKey,
  toKstMonthKey,
} from "@/lib/date-utils";

export type CountItem = { name: string; count: number };

export type LogStats = {
  monthLabel: string; // "2026년 11월"
  totalThisMonth: number;
  totalAll: number;
  speciesThisMonth: CountItem[]; // 이번 달 어종별 마릿수 (많은 순)
  topSpeciesThisMonth: CountItem | null; // 이번 달 최다 포획 어종
  longestThisMonth: { name: string; length_cm: number } | null; // 이번 달 최대어
  topRigs: CountItem[]; // 전체 기록 기준 주요 성공 채비 Top 3
  monthlyTrend: { month: string; label: string; count: number }[]; // 최근 6개월 조과
};

/** 이름별 개수를 세서 많은 순으로 정렬 */
function countBy(names: string[]): CountItem[] {
  const map = new Map<string, number>();
  for (const name of names) map.set(name, (map.get(name) ?? 0) + 1);
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

const monthOf = (c: Catch) => toKstMonthKey(new Date(c.caught_at)); // "2026-11" (한국 시간)
const yearOf = (c: Catch) => Number(monthOf(c).slice(0, 4));

/** 가장 많이 나온 값 하나 (없으면 null) */
function mostCommon(values: (string | null)[]): string | null {
  return countBy(values.map((v) => v?.trim() ?? "").filter(Boolean))[0]?.name ?? null;
}

/** 월 통계 계산. thisMonth = 화면에서 고른 달 "2026-11" */
export function computeStats(catches: Catch[], thisMonth: string): LogStats {
  const thisMonthCatches = catches.filter((c) => monthOf(c) === thisMonth);

  const speciesThisMonth = countBy(thisMonthCatches.map((c) => c.species_name));

  const longest = thisMonthCatches
    .filter((c) => c.length_cm !== null)
    .sort((a, b) => b.length_cm! - a.length_cm!)[0];

  const topRigs = countBy(
    catches.map((c) => c.rig?.trim() ?? "").filter((rig) => rig !== ""),
  ).slice(0, 3);

  // 고른 달까지 최근 6개월 (기록이 없는 달도 0으로 표시) — AI 월간 리포트용
  const monthlyTrend = Array.from({ length: 6 }, (_, i) => {
    const month = shiftMonthKey(thisMonth, i - 5);
    return {
      month,
      label: `${Number(month.slice(5))}월`,
      count: catches.filter((c) => monthOf(c) === month).length,
    };
  });

  return {
    monthLabel: formatMonthKey(thisMonth),
    totalThisMonth: thisMonthCatches.length,
    totalAll: catches.length,
    speciesThisMonth,
    topSpeciesThisMonth: speciesThisMonth[0] ?? null,
    longestThisMonth: longest
      ? { name: longest.species_name, length_cm: longest.length_cm! }
      : null,
    topRigs,
    monthlyTrend,
  };
}

// ── 1. 연간 요약 ─────────────────────────────────────────────────────

export type YearSummary = {
  year: number;
  total: number; // 총 마릿수
  speciesCount: number; // 잡은 어종 수
  topSpecies: CountItem | null; // 최다 어종
  tripDays: number; // 출조 일수 (기록이 있는 날짜 수, 한국 시간 기준)
  longest: { name: string; length_cm: number } | null; // 최대어(길이)
  heaviest: { name: string; weight_g: number } | null; // 최대어(무게)
};

export function computeYearSummary(catches: Catch[], year: number): YearSummary {
  const list = catches.filter((c) => yearOf(c) === year);
  const species = countBy(list.map((c) => c.species_name));
  const longest = list.filter((c) => c.length_cm !== null).sort((a, b) => b.length_cm! - a.length_cm!)[0];
  const heaviest = list.filter((c) => c.weight_g !== null).sort((a, b) => b.weight_g! - a.weight_g!)[0];
  return {
    year,
    total: list.length,
    speciesCount: new Set(list.map((c) => c.species_id)).size,
    topSpecies: species[0] ?? null,
    tripDays: new Set(list.map((c) => toKstDateKey(new Date(c.caught_at)))).size,
    longest: longest ? { name: longest.species_name, length_cm: longest.length_cm! } : null,
    heaviest: heaviest ? { name: heaviest.species_name, weight_g: heaviest.weight_g! } : null,
  };
}

// ── 3. 월별 조과 추이 (고른 연도 1~12월) ──────────────────────────────────

export function computeYearTrend(catches: Catch[], year: number): LogStats["monthlyTrend"] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, label: `${i + 1}월`, count: catches.filter((c) => monthOf(c) === month).length };
  });
}

// ── 4. 이번 달 어종별 마릿수 표 ─────────────────────────────────────────

export type SpeciesRow = {
  speciesId: string;
  name: string;
  count: number;
  maxLength: number | null; // 가장 긴 길이(cm)
  maxWeight: number | null; // 가장 무거운 무게(g)
  mainRig: string | null; // 이 달에 이 어종에 가장 많이 쓴 채비
};

export function computeSpeciesTable(catches: Catch[], month: string): SpeciesRow[] {
  const bySpecies = new Map<string, Catch[]>();
  for (const c of catches) {
    if (monthOf(c) !== month) continue;
    bySpecies.set(c.species_id, [...(bySpecies.get(c.species_id) ?? []), c]);
  }
  const max = (vals: (number | null)[]) => {
    const nums = vals.filter((v): v is number => v !== null);
    return nums.length > 0 ? Math.max(...nums) : null;
  };
  return [...bySpecies.entries()]
    .map(([speciesId, list]) => ({
      speciesId,
      name: list[0].species_name,
      count: list.length,
      maxLength: max(list.map((c) => c.length_cm)),
      maxWeight: max(list.map((c) => c.weight_g)),
      mainRig: mostCommon(list.map((c) => c.rig)),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

// ── 5. 포인트 랭킹 ────────────────────────────────────────────────────

/**
 * 포인트로 묶는 기준: 포인트 이름(spot_name)이 있으면 "포인트 + 시·군·구",
 * 없으면 시·군·구 (같은 이름의 포인트가 다른 지역에 있어도 섞이지 않게 시·군·구를 함께 씀).
 * 둘 다 없으면(지역 미입력) 랭킹에서 뺌
 */
export function spotKeyOf(c: Pick<Catch, "spot_name" | "city" | "province">): string | null {
  const spot = c.spot_name?.trim() || null;
  const area = c.city ?? null;
  if (!spot && !area) return null;
  return `${spot ?? ""}|${area ?? c.province ?? ""}`;
}

export type SpotRow = {
  key: string; // spotKeyOf 값 (누르면 이 포인트 기록만 보기)
  spot: string | null; // 포인트 이름 (없으면 null → 시·군·구로 묶은 줄)
  area: string | null; // 시·군·구 (없으면 시·도)
  count: number;
  mainSpecies: string; // "넙치" / "넙치 외 2종"
  lastVisit: string; // 최근 방문(잡은) 시각 ISO
};

export type RankingPeriod = { kind: "year"; year: number } | { kind: "month"; month: string };

export function computeSpotRanking(catches: Catch[], period: RankingPeriod, limit = 5): SpotRow[] {
  const inPeriod = (c: Catch) => (period.kind === "year" ? yearOf(c) === period.year : monthOf(c) === period.month);
  const bySpot = new Map<string, Catch[]>();
  for (const c of catches) {
    const key = spotKeyOf(c);
    if (!key || !inPeriod(c)) continue;
    bySpot.set(key, [...(bySpot.get(key) ?? []), c]);
  }
  return [...bySpot.entries()]
    .map(([key, list]) => {
      const species = countBy(list.map((c) => c.species_name));
      return {
        key,
        spot: list[0].spot_name?.trim() || null,
        area: list[0].city ?? list[0].province,
        count: list.length,
        mainSpecies: species.length > 1 ? `${species[0].name} 외 ${species.length - 1}종` : species[0].name,
        lastVisit: list.map((c) => c.caught_at).sort().at(-1)!,
      };
    })
    .sort((a, b) => b.count - a.count || b.lastVisit.localeCompare(a.lastVisit))
    .slice(0, limit);
}

// ── 기록 화면: 내가 썼던 채비·미끼 ─────────────────────────────────────

/**
 * 내 기록에서 채비(또는 미끼) 값을 골라 칩 목록으로: 같은 어종에 쓴 것 먼저, 그 안에서 많이 쓴 순, 최대 limit개
 * (같은 값은 공백·대소문자 차이 없이 하나로)
 */
export function rankMyGear(
  rows: { species_id: string; rig: string | null; bait: string | null }[],
  field: "rig" | "bait",
  speciesId: string,
  limit = 6,
): string[] {
  const stats = new Map<string, { value: string; same: number; total: number }>();
  for (const r of rows) {
    const value = r[field]?.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    const s = stats.get(key) ?? { value, same: 0, total: 0 };
    s.total++;
    if (r.species_id === speciesId) s.same++;
    stats.set(key, s);
  }
  return [...stats.values()]
    .sort((a, b) => Number(b.same > 0) - Number(a.same > 0) || b.same - a.same || b.total - a.total)
    .slice(0, limit)
    .map((s) => s.value);
}

// ── 탭별 묶어 보기 ───────────────────────────────────────────────────

export type GroupBy = "date" | "species" | "region";

export type CatchGroup = {
  key: string;
  label: string;
  items: Catch[];
};

const NO_REGION = "지역 미입력";

/** 기록을 날짜별 / 어종별 / 지역별로 묶기 */
export function groupCatches(catches: Catch[], by: GroupBy): CatchGroup[] {
  const groups = new Map<string, CatchGroup>();

  for (const c of catches) {
    const date = new Date(c.caught_at);
    let key: string;
    let label: string;
    if (by === "date") {
      key = toKstDateKey(date);
      label = formatKstDate(date);
    } else if (by === "species") {
      key = c.species_id;
      label = c.species_name;
    } else {
      // 시·도 + 시·군·구 (세 칸이 비어 있는 예전 기록은 region 글자 그대로)
      key = [c.province, c.city].filter(Boolean).join(" ") || c.region?.trim() || NO_REGION;
      label = key;
    }

    if (!groups.has(key)) groups.set(key, { key, label, items: [] });
    groups.get(key)!.items.push(c);
  }

  const list = [...groups.values()];
  if (by === "date") {
    // 최근 날짜가 위로
    return list.sort((a, b) => b.key.localeCompare(a.key));
  }
  // 어종별·지역별은 많이 잡은 순 ("지역 미입력"은 맨 아래)
  return list.sort((a, b) => {
    if (a.key === NO_REGION) return 1;
    if (b.key === NO_REGION) return -1;
    return b.items.length - a.items.length;
  });
}
