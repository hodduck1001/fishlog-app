"use client";
// 낚시 일지 본문 (브라우저에서 실행).
// 1) 화면이 열리면 Supabase에서 기록을 불러옴
// 2) lib/stats.ts로 통계를 계산해서 통계 영역(그래프·AI 리포트)에 넘김
// 3) 날짜별 / 어종별 / 지역별 탭으로 묶어서 카드 목록을 보여줌

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { deleteCatch, fetchCatches, type Catch } from "@/lib/catches";
import { computeStats, groupCatches, type GroupBy } from "@/lib/stats";
import StatsSection from "./stats-section";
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

  // 기록·탭이 바뀔 때만 다시 계산 (useMemo = 계산 결과 기억해 두기)
  const stats = useMemo(
    () => (state.status === "done" ? computeStats(state.catches, state.now) : null),
    [state],
  );
  const groups = useMemo(
    () => (state.status === "done" ? groupCatches(state.catches, tab) : []),
    [state, tab],
  );

  if (state.status === "loading") {
    return (
      <p className="mt-10 flex items-center justify-center gap-2 text-slate-500">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-sky-600 border-t-transparent" />
        일지를 불러오는 중…
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        😥 {state.message}
      </div>
    );
  }

  const catches = state.catches;
  if (catches.length === 0) {
    return (
      <div className="mt-10 flex flex-col items-center gap-3 text-center text-slate-600">
        <div className="text-5xl">🎣</div>
        <p>아직 기록이 없어요.<br />첫 조과를 기록해 보세요!</p>
        <Link href="/log/new" className="rounded-xl bg-sky-600 px-5 py-3 font-bold text-white">
          첫 기록 남기기
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-5 flex flex-col gap-6">
      {stats && <StatsSection stats={stats} />}

      {/* ── 기록 목록 ── */}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">기록 모아보기 ({catches.length}건)</h2>

        {/* 탭 버튼 */}
        <div className="grid grid-cols-3 rounded-xl bg-slate-200 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-lg py-2 text-sm font-semibold ${
                tab === t.key ? "bg-white text-sky-700 shadow-sm" : "text-slate-600"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 묶음별 카드 */}
        {groups.map((g) => (
          <div key={g.key} className="flex flex-col gap-2">
            <h3 className="mt-2 text-sm font-bold text-slate-700">
              {g.label} <span className="font-normal text-slate-500">· {g.items.length}마리</span>
            </h3>
            {g.items.map((c) => (
              <CatchCard
                key={c.id}
                item={c}
                showDate={tab !== "date"}
                onDelete={handleDelete}
              />
            ))}
          </div>
        ))}
      </section>
    </div>
  );
}
