// 일지 통계 계산 + 탭별 묶기. DB나 화면과 상관없는 "순수 계산" 함수만 모아 둔 파일입니다.
// (같은 입력이면 항상 같은 결과 → 테스트하기 쉽고, 발표 때 설명하기도 쉬움)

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

/** 통계 계산. now = "이번 달"을 정하는 기준 시각 */
export function computeStats(catches: Catch[], now: Date): LogStats {
  const thisMonth = toKstMonthKey(now);
  const monthOf = (c: Catch) => toKstMonthKey(new Date(c.caught_at));
  const thisMonthCatches = catches.filter((c) => monthOf(c) === thisMonth);

  const speciesThisMonth = countBy(thisMonthCatches.map((c) => c.species_name));

  const longest = thisMonthCatches
    .filter((c) => c.length_cm !== null)
    .sort((a, b) => b.length_cm! - a.length_cm!)[0];

  const topRigs = countBy(
    catches.map((c) => c.rig?.trim() ?? "").filter((rig) => rig !== ""),
  ).slice(0, 3);

  // 최근 6개월 (기록이 없는 달도 0으로 표시)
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
      key = c.region?.trim() || NO_REGION;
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
