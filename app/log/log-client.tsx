"use client";
// 낚시 일지 본문 (브라우저에서 실행).
// 1) 화면이 열리면 Supabase에서 기록을 불러옴
// 2) 연도·월을 고르면 lib/stats.ts로 통계를 계산해서 통계 영역에 넘김
//    (연간 요약 → 이번 달 통계 → 월별 추이 → 포인트·선사 랭킹)
// 3) 날짜별 / 어종별 / 지역별 탭으로 묶어서 카드 목록을 보여줌
//    랭킹에서 포인트(또는 선사)를 누르면 그 포인트(그 기간) 기록만 보여줌

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { deleteCatch, fetchCatches, type Catch } from "@/lib/catches";
import {
  computeSpotRanking,
  computeStats,
  computeYearSummary,
  computeYearTrend,
  groupCatches,
  rankingKeyOf,
  type GroupBy,
  type RankingKind,
  type RankingPeriod,
  type SpotRow,
} from "@/lib/stats";
import { toKstMonthKey } from "@/lib/date-utils";
import StatsSection, { type RankingTab } from "./stats-section";
import CatchCard from "./catch-card";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; catches: Catch[]; now: Date };

const TABS: { key: GroupBy; label: string }[] = [
  { key: "date", label: "날짜별" },
  { key: "species", label: "어종별" },
  { key: "region", label: "지역별" },
];

export default function LogClient() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [tab, setTab] = useState<GroupBy>("date");
  // 고른 연도·월 (null = 아직 안 고름 → 기록을 불러온 시점의 이번 달)
  const [picked, setPicked] = useState<{ year: number; month: number } | null>(null);
  const [rankingTab, setRankingTab] = useState<RankingTab>("year");
  const [rankingKind, setRankingKind] = useState<RankingKind>("spot"); // [포인트] / [선사] 탭
  // 랭킹에서 누른 포인트·선사 (그 포인트·그 기간 기록만 목록에 보여줌)
  const [spotFilter, setSpotFilter] = useState<{
    key: string;
    kind: RankingKind;
    label: string;
    period: RankingPeriod;
  } | null>(null);
  const listRef = useRef<HTMLElement>(null);

  // 화면이 처음 열릴 때 한 번만 기록 불러오기
  useEffect(() => {
    let cancelled = false; // 화면을 벗어난 뒤 도착한 응답은 무시
    fetchCatches()
      .then((catches) => {
        // now = "이번 달"의 기준 시각 (불러온 순간으로 고정)
        if (!cancelled) setState({ status: "done", catches, now: new Date() });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            message: err instanceof Error ? err.message : "기록을 불러오지 못했어요.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 카드의 삭제 버튼 → DB에서 지우고, 성공하면 화면 목록에서도 빼기 (통계도 자동으로 다시 계산됨)
  async function handleDelete(item: Catch) {
    await deleteCatch(item);
    setState((s) =>
      s.status === "done" ? { ...s, catches: s.catches.filter((c) => c.id !== item.id) } : s,
    );
  }

  // 고른 기간 (안 골랐으면 기록을 불러온 시점의 이번 달, 한국 시간)
  const nowMonth = state.status === "done" ? toKstMonthKey(state.now) : "2026-01";
  const year = picked?.year ?? Number(nowMonth.slice(0, 4));
  const month = picked?.month ?? Number(nowMonth.slice(5));
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const catchList = useMemo(() => (state.status === "done" ? state.catches : []), [state]);
  const rankingPeriod: RankingPeriod =
    rankingTab === "year" ? { kind: "year", year } : { kind: "month", month: monthKey };

  // 기록·기간이 바뀔 때만 다시 계산 (useMemo = 계산 결과 기억해 두기)
  const statsView = useMemo(
    () => ({
      yearSummary: computeYearSummary(catchList, year),
      stats: computeStats(catchList, monthKey),
      yearTrend: computeYearTrend(catchList, year),
    }),
    [catchList, year, monthKey],
  );
  const ranking = useMemo(
    () =>
      computeSpotRanking(
        catchList,
        rankingTab === "year" ? { kind: "year", year } : { kind: "month", month: monthKey },
        rankingKind,
      ),
    [catchList, rankingTab, rankingKind, year, monthKey],
  );
  // 목록: 포인트를 골랐으면 그 포인트·그 기간 기록만
  const listed = useMemo(() => {
    if (!spotFilter) return catchList;
    const p = spotFilter.period;
    return catchList.filter((c) => {
      const mk = toKstMonthKey(new Date(c.caught_at));
      const inPeriod = p.kind === "year" ? mk.startsWith(`${p.year}-`) : mk === p.month;
      return inPeriod && rankingKeyOf(c, spotFilter.kind) === spotFilter.key;
    });
  }, [catchList, spotFilter]);
  const groups = useMemo(() => groupCatches(listed, tab), [listed, tab]);

  // 고를 수 있는 연도: 기록이 있는 연도 + 올해
  const years = [...new Set([Number(nowMonth.slice(0, 4)), ...catchList.map((c) => Number(toKstMonthKey(new Date(c.caught_at)).slice(0, 4)))])].sort((a, b) => b - a);

  function pickSpot(row: SpotRow) {
    const periodLabel = rankingPeriod.kind === "year" ? `${year}년` : `${year}년 ${month}월`;
    setSpotFilter({
      key: row.key,
      kind: rankingKind,
      label: `${rankingKind === "boat" ? "🚤 " : ""}${[row.name, row.area].filter(Boolean).join(" · ")} (${periodLabel})`,
      period: rankingPeriod,
    });
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (state.status === "loading") {
    return (
      <p className="mt-10 flex items-center justify-center gap-2 text-ink-500">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-sea-600 border-t-transparent" />
        일지를 불러오는 중…
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mt-6 border-l-4 border-danger-500 bg-danger-50 p-4 text-sm text-danger-800">
        😥 {state.message}
      </div>
    );
  }

  const catches = state.catches;
  if (catches.length === 0) {
    return (
      <div className="mt-10 flex flex-col items-center gap-3 text-center text-ink-600">
        <div className="text-5xl">🎣</div>
        <p>아직 기록이 없어요.<br />첫 조과를 기록해 보세요!</p>
        <Link href="/log/new" className="rounded-lg bg-coral-400 px-5 py-3 font-bold text-ink-950 active:bg-coral-500">
          첫 기록 남기기
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-5 flex flex-col gap-6">
      {/* ── 기간 고르기 ── */}
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-ink-700">📅 기간</span>
        <select
          value={year}
          onChange={(e) => setPicked({ year: Number(e.target.value), month })}
          aria-label="연도"
          className="rounded-lg border border-ink-300 bg-surface px-2 py-1.5 text-sm"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}년
            </option>
          ))}
        </select>
        <select
          value={month}
          onChange={(e) => setPicked({ year, month: Number(e.target.value) })}
          aria-label="월"
          className="rounded-lg border border-ink-300 bg-surface px-2 py-1.5 text-sm"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>
              {m}월
            </option>
          ))}
        </select>
      </div>

      <StatsSection
        monthKey={monthKey}
        {...statsView}
        ranking={ranking}
        rankingKind={rankingKind}
        onRankingKind={setRankingKind}
        rankingTab={rankingTab}
        onRankingTab={setRankingTab}
        onPickSpot={pickSpot}
      />

      {/* ── 기록 목록 ── */}
      <section ref={listRef} className="flex scroll-mt-4 flex-col gap-3 border-t border-ink-200 pt-5">
        <h2 className="text-lg font-bold">기록 모아보기 ({listed.length}건)</h2>
        {spotFilter && (
          <p className="flex items-center justify-between gap-2 rounded-md bg-sea-50 px-3 py-2 text-sm text-sea-900">
            <span>📍 {spotFilter.label} 기록만 보는 중</span>
            <button
              type="button"
              onClick={() => setSpotFilter(null)}
              className="shrink-0 rounded-md border border-sea-300 bg-surface px-2 py-1 text-xs font-semibold text-sea-800"
            >
              ✕ 전체 보기
            </button>
          </p>
        )}

        {/* 탭 버튼 */}
        <div className="grid grid-cols-3 rounded-lg border border-ink-200 bg-surface p-0.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-md py-2 text-sm font-semibold ${
                tab === t.key ? "bg-sea-100 text-sea-900" : "text-ink-600"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 묶음별 목록 (장부처럼 제목 밑줄 + 얇은 구분선) */}
        {groups.map((g) => (
          <div key={g.key} className="flex flex-col">
            <h3 className="mt-2 border-b border-ink-300 pb-1.5 text-sm font-bold text-ink-700">
              {g.label} <span className="font-normal text-ink-500 tabular-nums">· {g.fishCount}마리</span>
            </h3>
            <div className="flex flex-col divide-y divide-ink-200">
              {g.items.map((c) => (
                <CatchCard
                  key={c.id}
                  item={c}
                  showDate={tab !== "date"}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
