// 일지 통계 계산 + 탭별 묶기. DB나 화면과 상관없는 "순수 계산" 함수만 모아 둔 파일입니다.
// (같은 입력이면 항상 같은 결과 → 테스트하기 쉽고, 발표 때 설명하기도 쉬움)
//
// /log 통계 화면 순서 (연도·월은 화면에서 골라 바꿈)
//  1. 연간 요약        computeYearSummary  (총 마릿수·어종 수·최다 어종·출조 일수·최대어)
//  2. 이번 달 통계      computeStats        (AI 월간 리포트도 이 값을 그대로 씀)
//  3. 월별 조과 추이    computeYearTrend    (고른 연도 1~12월)
//  4. 포인트 랭킹      computeSpotRanking  [포인트] 탭: 갯바위·방파제(방식 미입력 포함) 기록을 포인트로
//                                          [선사] 탭: 선상 기록을 선사(배) 이름으로 (없으면 시·군·구로 묶어 Top 5)
//
// ⚠️ "마릿수"는 모두 기록 건수가 아니라 count(한 기록의 마릿수) 합계로 계산 — 갈치 15마리를 한 번에 기록해도 15마리
//    (출조 일수·잡은 어종 수처럼 "몇 날·몇 종"을 세는 값과, 내가 쓴 채비 순위(사용 횟수)는 건수 그대로)
// 최대어: 길이(cm)가 있는 기록 중 가장 긴 것 → 없으면 갈치 크기(지)가 가장 큰 것 → 없으면 가장 무거운 것
//    (cm·지·g는 서로 바꿀 수 없어서 비교하지 않고 이 순서로 고름)

import { formatFinger, formatWeight, type Catch } from "@/lib/catches";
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
  longestThisMonth: { name: string; length_cm: number } | null; // 이번 달 가장 긴 고기 (AI 월간 리포트용)
  biggestThisMonth: Biggest | null; // 이번 달 최대어 화면 표시용 ("42cm" / "5지" / "1.2kg")
  // 전체 기록 기준 주요 성공 채비 Top 3 — 화면 섹션은 2026-11-29 요청으로 뺐지만 AI 월간 리포트 입력으로는 계속 씀
  topRigs: CountItem[];
  monthlyTrend: { month: string; label: string; count: number }[]; // 최근 6개월 조과
};

/** 최대어 표시 (화면용): 어종 이름 + "42cm" / "5지" / "1.2kg" */
export type Biggest = { name: string; label: string };

/** 최대어 고르기: 길이(cm) → 갈치 크기(지) → 무게 순서 (단위가 달라 서로 비교하지 않음) */
function biggestOf(list: Catch[]): Biggest | null {
  const top = (value: (c: Catch) => number | null) =>
    list.filter((c) => value(c) !== null).sort((a, b) => value(b)! - value(a)!)[0];
  const longest = top((c) => c.length_cm);
  if (longest) return { name: longest.species_name, label: `${longest.length_cm}cm` };
  const widest = top((c) => c.size_finger);
  if (widest) return { name: widest.species_name, label: formatFinger(widest.size_finger!) };
  const heaviest = top((c) => c.weight_g);
  if (heaviest) return { name: heaviest.species_name, label: formatWeight(heaviest.weight_g!) };
  return null;
}

/** 기록들의 마릿수 합계 (count 합) */
export function sumCount(catches: Pick<Catch, "count">[]): number {
  return catches.reduce((sum, c) => sum + c.count, 0);
}

/** 이름별 마릿수(count 합)를 세서 많은 순으로 정렬 — 이름이 빈 기록은 뺌 */
function countBy(catches: Catch[], nameOf: (c: Catch) => string | null | undefined): CountItem[] {
  const map = new Map<string, number>();
  for (const c of catches) {
    const name = nameOf(c)?.trim();
    if (name) map.set(name, (map.get(name) ?? 0) + c.count);
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

const monthOf = (c: Catch) => toKstMonthKey(new Date(c.caught_at)); // "2026-11" (한국 시간)
const yearOf = (c: Catch) => Number(monthOf(c).slice(0, 4));

/** 월 통계 계산. thisMonth = 화면에서 고른 달 "2026-11" */
export function computeStats(catches: Catch[], thisMonth: string): LogStats {
  const thisMonthCatches = catches.filter((c) => monthOf(c) === thisMonth);

  const speciesThisMonth = countBy(thisMonthCatches, (c) => c.species_name);

  const longest = thisMonthCatches
    .filter((c) => c.length_cm !== null)
    .sort((a, b) => b.length_cm! - a.length_cm!)[0];

  const topRigs = countBy(catches, (c) => c.rig).slice(0, 3); // 그 채비로 잡은 마릿수 순

  // 고른 달까지 최근 6개월 (기록이 없는 달도 0으로 표시) — AI 월간 리포트용
  const monthlyTrend = Array.from({ length: 6 }, (_, i) => {
    const month = shiftMonthKey(thisMonth, i - 5);
    return {
      month,
      label: `${Number(month.slice(5))}월`,
      count: sumCount(catches.filter((c) => monthOf(c) === month)),
    };
  });

  return {
    monthLabel: formatMonthKey(thisMonth),
    totalThisMonth: sumCount(thisMonthCatches),
    totalAll: sumCount(catches),
    speciesThisMonth,
    topSpeciesThisMonth: speciesThisMonth[0] ?? null,
    longestThisMonth: longest
      ? { name: longest.species_name, length_cm: longest.length_cm! }
      : null,
    biggestThisMonth: biggestOf(thisMonthCatches),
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
  biggest: Biggest | null; // 최대어 (길이 → 크기(지) → 무게 순서로 고름)
};

export function computeYearSummary(catches: Catch[], year: number): YearSummary {
  const list = catches.filter((c) => yearOf(c) === year);
  const species = countBy(list, (c) => c.species_name);
  return {
    year,
    total: sumCount(list),
    speciesCount: new Set(list.map((c) => c.species_id)).size,
    topSpecies: species[0] ?? null,
    tripDays: new Set(list.map((c) => toKstDateKey(new Date(c.caught_at)))).size,
    biggest: biggestOf(list),
  };
}

// ── 3. 월별 조과 추이 (고른 연도 1~12월) ──────────────────────────────────

export function computeYearTrend(catches: Catch[], year: number): LogStats["monthlyTrend"] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, label: `${i + 1}월`, count: sumCount(catches.filter((c) => monthOf(c) === month)) };
  });
}

// ── 4. 포인트 랭킹 ────────────────────────────────────────────────────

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

/** 랭킹 탭: spot = 포인트 (갯바위·방파제·방식 미입력 기록), boat = 선사 (선상 기록) */
export type RankingKind = "spot" | "boat";

/**
 * 랭킹에서 묶는 기준 (탭마다 다름). 그 탭에 들어가지 않는 기록이면 null
 *  - 포인트 탭: 선상이 아닌 기록 → spotKeyOf (예전 기록은 방식이 비어 있어 모두 여기)
 *  - 선사 탭: 선상 기록 → "선사 이름 + 시·군·구" (선사 이름이 없으면 시·군·구)
 */
export function rankingKeyOf(
  c: Pick<Catch, "spot_name" | "city" | "province" | "fishing_type" | "boat_name">,
  kind: RankingKind,
): string | null {
  if (kind === "spot") return c.fishing_type === "선상" ? null : spotKeyOf(c);
  if (c.fishing_type !== "선상") return null;
  const boat = c.boat_name?.trim() || null;
  const area = c.city ?? null;
  if (!boat && !area) return null;
  return `boat|${boat ?? ""}|${area ?? c.province ?? ""}`;
}

export type SpotRow = {
  key: string; // rankingKeyOf 값 (누르면 이 포인트·선사 기록만 보기)
  name: string | null; // 포인트 이름 또는 선사(배) 이름 (없으면 null → 시·군·구로 묶은 줄)
  area: string | null; // 시·군·구 (없으면 시·도)
  count: number;
  mainSpecies: string; // "넙치" / "넙치 외 2종"
  lastVisit: string; // 최근 방문(잡은) 시각 ISO
};

export type RankingPeriod = { kind: "year"; year: number } | { kind: "month"; month: string };

export function computeSpotRanking(
  catches: Catch[],
  period: RankingPeriod,
  kind: RankingKind = "spot",
  limit = 5,
): SpotRow[] {
  const inPeriod = (c: Catch) => (period.kind === "year" ? yearOf(c) === period.year : monthOf(c) === period.month);
  const bySpot = new Map<string, Catch[]>();
  for (const c of catches) {
    const key = rankingKeyOf(c, kind);
    if (!key || !inPeriod(c)) continue;
    bySpot.set(key, [...(bySpot.get(key) ?? []), c]);
  }
  return [...bySpot.entries()]
    .map(([key, list]) => {
      const species = countBy(list, (c) => c.species_name);
      return {
        key,
        name: (kind === "boat" ? list[0].boat_name : list[0].spot_name)?.trim() || null,
        area: list[0].city ?? list[0].province,
        count: sumCount(list),
        mainSpecies: species.length > 1 ? `${species[0].name} 외 ${species.length - 1}종` : species[0].name,
        lastVisit: list.map((c) => c.caught_at).sort().at(-1)!,
      };
    })
    .sort((a, b) => b.count - a.count || b.lastVisit.localeCompare(a.lastVisit))
    .slice(0, limit);
}

// ── 기록 화면: 내가 썼던 채비·미끼·낚시대·선사 이름 ──────────────────────────

/**
 * 내 기록에서 값(채비·미끼·낚시대·선사 이름)을 골라 목록으로: isSame(같은 어종 / 같은 시·군·구)인 기록에 쓴 것 먼저,
 * 그 안에서 많이 쓴 순, 최대 limit개 (같은 값은 공백·대소문자 차이 없이 하나로)
 */
export function rankMyGear<R>(
  rows: R[],
  valueOf: (row: R) => string | null | undefined,
  isSame: (row: R) => boolean,
  limit = 6,
): string[] {
  const stats = new Map<string, { value: string; same: number; total: number }>();
  for (const r of rows) {
    const value = valueOf(r)?.trim();
    if (!value) continue;
    const key = value.replace(/\s/g, "").toLowerCase();
    const s = stats.get(key) ?? { value, same: 0, total: 0 };
    s.total++;
    if (isSame(r)) s.same++;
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
  fishCount: number; // 이 묶음의 마릿수 (count 합)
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

    if (!groups.has(key)) groups.set(key, { key, label, items: [], fishCount: 0 });
    const g = groups.get(key)!;
    g.items.push(c);
    g.fishCount += c.count;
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
    return b.fishCount - a.fishCount;
  });
}
