// 통계 영역 (위에서부터)
//  1. 연간 요약 (작은 카드 한 줄)        2. 이번 달 통계 (요약 숫자 + AI 월간 리포트 + 주요 채비 Top 3)
//  3. 월별 조과 추이 (고른 연도 1~12월)  4. 이번 달 어종별 마릿수 표
//  5. 포인트 랭킹 (연간/월간 탭, 누르면 그 포인트 기록만 보기)
// 계산은 lib/stats.ts, 연도·월 선택과 포인트 필터는 log-client.tsx가 담당

import type { LogStats, SpeciesRow, SpotRow, YearSummary } from "@/lib/stats";
import { formatWeight } from "@/lib/catches";
import { MonthlyTrendChart } from "./stats-charts";
import MonthlyReport from "./monthly-report";

export type RankingTab = "year" | "month";

type Props = {
  monthKey: string; // "2026-11"
  yearSummary: YearSummary;
  stats: LogStats; // 고른 달 통계
  yearTrend: LogStats["monthlyTrend"];
  speciesTable: SpeciesRow[];
  ranking: SpotRow[];
  rankingTab: RankingTab;
  onRankingTab: (tab: RankingTab) => void;
  onPickSpot: (row: SpotRow) => void;
};

export default function StatsSection(props: Props) {
  const { yearSummary: y, stats, monthKey } = props;
  const monthNum = Number(monthKey.slice(5));

  return (
    <section className="flex flex-col gap-3">
      {/* ── 1. 연간 요약 ── */}
      <div>
        <h2 className="mb-1.5 text-lg font-bold">🗓️ {y.year}년 연간 요약</h2>
        <div className="grid grid-cols-5 gap-1.5 text-center">
          <MiniTile label="총 마릿수" value={`${y.total}마리`} />
          <MiniTile label="잡은 어종" value={`${y.speciesCount}종`} />
          <MiniTile label="최다 어종" value={y.topSpecies?.name ?? "-"} sub={y.topSpecies ? `${y.topSpecies.count}마리` : undefined} />
          <MiniTile label="출조 일수" value={`${y.tripDays}일`} />
          <MiniTile
            label="최대어"
            value={
              y.longest ? `${y.longest.length_cm}cm` : y.heaviest ? formatWeight(y.heaviest.weight_g) : "-"
            }
            sub={y.longest?.name ?? y.heaviest?.name}
          />
        </div>
      </div>

      {/* ── 2. 이번 달(고른 달) 통계 ── */}
      <h2 className="mt-2 text-lg font-bold">📊 {stats.monthLabel} 통계</h2>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Tile label="이달 조과" value={`${stats.totalThisMonth}마리`} />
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
      {/* 달을 바꾸면 리포트도 새로 (key가 바뀌면 새로 만들어짐) */}
      <MonthlyReport key={monthKey} stats={stats} />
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

      {/* ── 3. 월별 조과 추이 ── */}
      <Card title="월별 조과 추이" note={`${y.year}년`}>
        <MonthlyTrendChart data={props.yearTrend} />
      </Card>

      {/* ── 4. 어종별 마릿수 표 ── */}
      <Card title={`${monthNum}월 어종별 마릿수`}>
        {props.speciesTable.length > 0 ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-1.5 pr-2 font-semibold">어종</th>
                <th className="py-1.5 pr-2 text-right font-semibold">마릿수</th>
                <th className="py-1.5 pr-2 text-right font-semibold">최대 크기</th>
                <th className="py-1.5 font-semibold">주요 채비</th>
              </tr>
            </thead>
            <tbody>
              {props.speciesTable.map((r) => (
                <tr key={r.speciesId} className="border-b border-slate-100 align-top last:border-0">
                  <td className="py-2 pr-2 font-semibold whitespace-nowrap">{r.name}</td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap text-sky-700">{r.count}마리</td>
                  <td className="py-2 pr-2 text-right text-xs whitespace-nowrap">
                    {[r.maxLength !== null ? `${r.maxLength}cm` : null, r.maxWeight !== null ? formatWeight(r.maxWeight) : null]
                      .filter(Boolean)
                      .join(" · ") || "-"}
                  </td>
                  <td className="py-2 text-xs break-keep text-slate-600">{r.mainRig ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-4 text-center text-sm text-slate-500">{monthNum}월 기록이 없어요.</p>
        )}
      </Card>

      {/* ── 5. 포인트 랭킹 ── */}
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <h3 className="font-semibold">📍 많이 잡은 포인트 Top 5</h3>
        {/* 연간 / 월간 탭 (제목 아래 한 줄 — 좁은 화면에서도 글자가 꺾이지 않게) */}
        <div className="mt-2 mb-2 grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-sm">
          {(["year", "month"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => props.onRankingTab(t)}
              className={`rounded-md py-1.5 font-semibold ${
                props.rankingTab === t ? "bg-white text-sky-700 shadow-sm" : "text-slate-500"
              }`}
            >
              {t === "year" ? `연간 (${y.year}년)` : `월간 (${monthNum}월)`}
            </button>
          ))}
        </div>
        {props.ranking.length > 0 ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="w-7 py-1.5 font-semibold">순위</th>
                <th className="py-1.5 pr-2 font-semibold">포인트(시·군·구)</th>
                <th className="py-1.5 pr-2 text-right font-semibold">마릿수</th>
                <th className="py-1.5 pr-2 font-semibold">주요 어종</th>
                <th className="py-1.5 text-right font-semibold">최근</th>
              </tr>
            </thead>
            <tbody>
              {props.ranking.map((r, i) => (
                <tr key={r.key} className="border-b border-slate-100 align-top last:border-0">
                  <td className="py-2 text-center">{["🥇", "🥈", "🥉"][i] ?? i + 1}</td>
                  <td className="py-2 pr-2">
                    <button
                      type="button"
                      onClick={() => props.onPickSpot(r)}
                      className="text-left font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2"
                    >
                      {r.spot ?? r.area}
                    </button>
                    {r.spot && r.area && <span className="block text-xs text-slate-500">{r.area}</span>}
                  </td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap">{r.count}마리</td>
                  <td className="py-2 pr-2 text-xs break-keep text-slate-600">{r.mainSpecies}</td>
                  <td className="py-2 text-right text-xs whitespace-nowrap text-slate-500">{formatShortDate(r.lastVisit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-2 text-center text-sm text-slate-500">
            이 기간에 포인트·시·군·구가 입력된 기록이 없어요.
          </p>
        )}
        <p className="mt-2 text-xs text-slate-500">포인트 이름이 없는 기록은 시·군·구로 묶었어요. 포인트를 누르면 그 기록만 보여요.</p>
      </div>
    </section>
  );
}

/** ISO → "11/22" (한국 시간) */
function formatShortDate(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

function MiniTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-white px-1 py-2 shadow-sm">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-0.5 truncate text-sm font-bold">{value}</p>
      {sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}
    </div>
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
