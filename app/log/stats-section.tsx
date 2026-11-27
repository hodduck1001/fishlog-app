// 통계 영역: 요약 숫자 카드 + 그래프 + 성공 채비 Top 3 + AI 월간 리포트

import type { LogStats } from "@/lib/stats";
import { SpeciesBarChart, MonthlyTrendChart } from "./stats-charts";
import MonthlyReport from "./monthly-report";

export default function StatsSection({ stats }: { stats: LogStats }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">📊 {stats.monthLabel} 통계</h2>

      {/* 요약 숫자 */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <Tile label="이번 달 조과" value={`${stats.totalThisMonth}마리`} />
        <Tile
          label="최다 포획"
          value={stats.topSpeciesThisMonth?.name ?? "-"}
          sub={stats.topSpeciesThisMonth ? `${stats.topSpeciesThisMonth.count}마리` : undefined}
        />
        <Tile
          label="이달의 최대어"
          value={stats.longestThisMonth ? `${stats.longestThisMonth.length_cm}cm` : "-"}
          sub={stats.longestThisMonth?.name}
        />
      </div>

      <MonthlyReport stats={stats} />

      <Card title="이번 달 어종별 마릿수">
        {stats.speciesThisMonth.length > 0 ? (
          <SpeciesBarChart data={stats.speciesThisMonth} />
        ) : (
          <p className="py-4 text-center text-sm text-slate-500">이번 달 기록이 아직 없어요.</p>
        )}
      </Card>

      <Card title="주요 성공 채비 Top 3" note="전체 기록 기준">
        {stats.topRigs.length > 0 ? (
          <ol className="flex flex-col gap-1.5 text-sm">
            {stats.topRigs.map((r, i) => (
              <li key={r.name} className="flex items-center gap-2">
                <span className="w-6 text-center text-base">{["🥇", "🥈", "🥉"][i]}</span>
                <span className="flex-1 truncate">{r.name}</span>
                <span className="font-semibold text-sky-700">{r.count}마리</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-2 text-center text-sm text-slate-500">채비 기록이 없어요.</p>
        )}
      </Card>

      <Card title="월별 조과 추이" note="최근 6개월">
        <MonthlyTrendChart data={stats.monthlyTrend} />
      </Card>
    </section>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 truncate text-lg font-bold">{value}</p>
      {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <h3 className="mb-2 font-semibold">
        {title} {note && <span className="text-xs font-normal text-slate-500">({note})</span>}
      </h3>
      {children}
    </div>
  );
}
