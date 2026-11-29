// 통계 영역 (위에서부터)
//  1. 연간 요약 (작은 카드 한 줄)        2. 이번 달 통계 (요약 숫자 + AI 월간 리포트)
//  3. 월별 조과 추이 (고른 연도 1~12월)  4. 랭킹 ([포인트]/[선사] 탭 × 연간/월간 탭, 누르면 그 기록만 보기)
//  (이번 달 어종별 마릿수 표는 2026-11-28, 주요 성공 채비 Top 3는 2026-11-29 요청으로 뺌 — 채비 기록·입력은 그대로)
// 계산은 lib/stats.ts, 연도·월 선택과 포인트 필터는 log-client.tsx가 담당

import type { LogStats, RankingKind, SpotRow, YearSummary } from "@/lib/stats";
import { MonthlyTrendChart } from "./stats-charts";
import MonthlyReport from "./monthly-report";

export type RankingTab = "year" | "month";

const KIND_TABS: { key: RankingKind; label: string }[] = [
  { key: "spot", label: "📍 포인트" },
  { key: "boat", label: "🚤 선사" },
];

type Props = {
  monthKey: string; // "2026-11"
  yearSummary: YearSummary;
  stats: LogStats; // 고른 달 통계
  yearTrend: LogStats["monthlyTrend"];
  ranking: SpotRow[];
  rankingKind: RankingKind;
  onRankingKind: (kind: RankingKind) => void;
  rankingTab: RankingTab;
  onRankingTab: (tab: RankingTab) => void;
  onPickSpot: (row: SpotRow) => void;
};

export default function StatsSection(props: Props) {
  const { yearSummary: y, stats, monthKey } = props;
  const monthNum = Number(monthKey.slice(5));
  const isBoat = props.rankingKind === "boat";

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
          {/* 최대어: 길이 → 갈치 크기(지) → 무게 순서로 고름 ("42cm" / "4지" / "1.2kg") */}
          <MiniTile label="최대어" value={y.biggest?.label ?? "-"} sub={y.biggest?.name} />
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
          value={stats.biggestThisMonth?.label ?? "-"}
          sub={stats.biggestThisMonth?.name}
        />
      </div>
      {/* 달을 바꾸면 리포트도 새로 (key가 바뀌면 새로 만들어짐) */}
      <MonthlyReport key={monthKey} stats={stats} />

      {/* ── 3. 월별 조과 추이 ── */}
      <Card title="월별 조과 추이" note={`${y.year}년`}>
        <MonthlyTrendChart data={props.yearTrend} />
      </Card>

      {/* ── 4. 랭킹: [포인트] 갯바위·방파제(방식 미입력 포함) / [선사] 선상 ── */}
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <h3 className="font-semibold">
          {isBoat ? "🚤 많이 잡은 선사 Top 5" : "📍 많이 잡은 포인트 Top 5"}
        </h3>
        {/* 포인트 / 선사 탭 */}
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-sm">
          {KIND_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={props.rankingKind === t.key}
              onClick={() => props.onRankingKind(t.key)}
              className={`rounded-lg border py-1.5 font-semibold ${
                props.rankingKind === t.key
                  ? "border-sky-600 bg-sky-600 text-white"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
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
                <th className="py-1.5 pr-2 font-semibold">{isBoat ? "선사(시·군·구)" : "포인트(시·군·구)"}</th>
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
                      {r.name ?? r.area}
                    </button>
                    {r.name && r.area && <span className="block text-xs text-slate-500">{r.area}</span>}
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
            {isBoat
              ? "이 기간에 선상으로 기록한 조과가 없어요."
              : "이 기간에 포인트·시·군·구가 입력된 기록이 없어요."}
          </p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          {isBoat
            ? "선상(🚤)으로 기록한 조과만 모았어요. 선사 이름이 없는 기록은 시·군·구로 묶었어요. 누르면 그 기록만 보여요."
            : "갯바위·방파제와 낚시 방식을 고르지 않은 기록이에요. 포인트 이름이 없는 기록은 시·군·구로 묶었어요. 누르면 그 기록만 보여요."}
        </p>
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
