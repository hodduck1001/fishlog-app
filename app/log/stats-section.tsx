// 통계 영역 (위에서부터)
//  1. 연간 요약 (숫자 한 묶음)            2. 이번 달 통계 (요약 숫자 + AI 월간 리포트)
//  3. 월별 조과 추이 (고른 연도 1~12월)  4. 랭킹 ([포인트]/[선사] 탭 × 연간/월간 탭, 누르면 그 기록만 보기)
//  (이번 달 어종별 마릿수 표는 2026-11-28, 주요 성공 채비 Top 3는 2026-11-29 요청으로 뺌 — 채비 기록·입력은 그대로)
//  섹션은 박스 없이 제목 + 위쪽 구분선으로 나눔 (2026-11-30 "조과 노트" 방향)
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
    <div className="flex flex-col gap-6">
      {/* ── 1. 연간 요약 ── */}
      <Block title={`🗓️ ${y.year}년 연간 요약`}>
        <dl className="grid grid-cols-3 gap-x-4 gap-y-3">
          <Stat label="총 마릿수" value={`${y.total}마리`} />
          <Stat label="잡은 어종" value={`${y.speciesCount}종`} />
          <Stat label="출조 일수" value={`${y.tripDays}일`} />
          <Stat label="최다 어종" value={y.topSpecies?.name ?? "-"} sub={y.topSpecies ? `${y.topSpecies.count}마리` : undefined} />
          {/* 최대어: 길이 → 갈치 크기(지) → 무게 순서로 고름 ("42cm" / "4지" / "1.2kg") */}
          <Stat label="최대어" value={y.biggest?.label ?? "-"} sub={y.biggest?.name} />
        </dl>
      </Block>

      {/* ── 2. 이번 달(고른 달) 통계 ── */}
      <Block title={`📊 ${stats.monthLabel} 통계`}>
        <dl className="grid grid-cols-3 gap-x-4 gap-y-3">
          <Stat label="이달 조과" value={`${stats.totalThisMonth}마리`} />
          <Stat
            label="최다 포획"
            value={stats.topSpeciesThisMonth?.name ?? "-"}
            sub={stats.topSpeciesThisMonth ? `${stats.topSpeciesThisMonth.count}마리` : undefined}
          />
          <Stat label="이달의 최대어" value={stats.biggestThisMonth?.label ?? "-"} sub={stats.biggestThisMonth?.name} />
        </dl>
        {/* 달을 바꾸면 리포트도 새로 (key가 바뀌면 새로 만들어짐) */}
        <MonthlyReport key={monthKey} stats={stats} />
      </Block>

      {/* ── 3. 월별 조과 추이 ── */}
      <Block title="월별 조과 추이" note={`${y.year}년`}>
        <MonthlyTrendChart data={props.yearTrend} />
      </Block>

      {/* ── 4. 랭킹: [포인트] 갯바위·방파제(방식 미입력 포함) / [선사] 선상 ── */}
      <Block title={isBoat ? "🚤 많이 잡은 선사 Top 5" : "📍 많이 잡은 포인트 Top 5"}>
        {/* 포인트 / 선사, 연간 / 월간 — 같은 모양의 전환 버튼 두 줄 */}
        <Segmented
          items={KIND_TABS}
          value={props.rankingKind}
          onChange={(k) => props.onRankingKind(k as RankingKind)}
        />
        <Segmented
          items={[
            { key: "year", label: `연간 (${y.year}년)` },
            { key: "month", label: `월간 (${monthNum}월)` },
          ]}
          value={props.rankingTab}
          onChange={(k) => props.onRankingTab(k as RankingTab)}
        />
        {props.ranking.length > 0 ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-300 text-left text-xs text-ink-500">
                <th className="w-8 py-1.5 font-semibold">순위</th>
                <th className="py-1.5 pr-2 font-semibold">{isBoat ? "선사(시·군·구)" : "포인트(시·군·구)"}</th>
                <th className="py-1.5 pr-2 text-right font-semibold">마릿수</th>
                <th className="py-1.5 pr-2 font-semibold">주요 어종</th>
                <th className="py-1.5 text-right font-semibold">최근</th>
              </tr>
            </thead>
            <tbody>
              {props.ranking.map((r, i) => (
                <tr key={r.key} className="border-b border-ink-200 align-top last:border-0">
                  <td className="py-2 text-center">{["🥇", "🥈", "🥉"][i] ?? i + 1}</td>
                  <td className="py-2 pr-2">
                    <button
                      type="button"
                      onClick={() => props.onPickSpot(r)}
                      className="text-left font-semibold text-sea-700 underline decoration-sea-300 underline-offset-2"
                    >
                      {r.name ?? r.area}
                    </button>
                    {r.name && r.area && <span className="block text-xs text-ink-500">{r.area}</span>}
                  </td>
                  <td className="py-2 pr-2 text-right whitespace-nowrap">{r.count}마리</td>
                  <td className="py-2 pr-2 text-xs break-keep text-ink-600">{r.mainSpecies}</td>
                  <td className="py-2 text-right text-xs whitespace-nowrap text-ink-500">{formatShortDate(r.lastVisit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-2 text-center text-sm text-ink-500">
            {isBoat
              ? "이 기간에 선상으로 기록한 조과가 없어요."
              : "이 기간에 포인트·시·군·구가 입력된 기록이 없어요."}
          </p>
        )}
        <p className="text-xs text-ink-500">
          {isBoat
            ? "선상(🚤)으로 기록한 조과만 모았어요. 선사 이름이 없는 기록은 시·군·구로 묶었어요. 누르면 그 기록만 보여요."
            : "갯바위·방파제와 낚시 방식을 고르지 않은 기록이에요. 포인트 이름이 없는 기록은 시·군·구로 묶었어요. 누르면 그 기록만 보여요."}
        </p>
      </Block>
    </div>
  );
}

/** ISO → "11/22" (한국 시간) */
function formatShortDate(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** 섹션: 위쪽 구분선 + 제목 (박스 없음) */
function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-ink-200 pt-5">
      <h2 className="text-lg font-bold">
        {title} {note && <span className="text-sm font-normal text-ink-500">({note})</span>}
      </h2>
      {children}
    </section>
  );
}

/** 숫자 하나: 작은 라벨 + 큰 값 (+ 보조 설명). 박스 없이 줄만 맞춤 */
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="mt-0.5 truncate text-lg font-bold tabular-nums">{value}</dd>
      {sub && <dd className="truncate text-xs text-ink-500">{sub}</dd>}
    </div>
  );
}

/** 전환 버튼 (일지 화면의 날짜별/어종별/지역별 탭과 같은 모양) */
function Segmented({
  items,
  value,
  onChange,
}: {
  items: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 rounded-lg border border-ink-200 bg-surface p-0.5 text-sm">
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-pressed={value === t.key}
          onClick={() => onChange(t.key)}
          className={`rounded-md py-1.5 font-semibold ${
            value === t.key ? "bg-sea-100 text-sea-900" : "text-ink-600"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
