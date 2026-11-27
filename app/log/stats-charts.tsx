"use client";
// Recharts로 그리는 월별 조과 추이 그래프. (그래프는 브라우저 화면 크기를 재야 해서 클라이언트 컴포넌트)
// (어종별 마릿수는 2026-11-28부터 표로 바꿔서 막대 그래프는 없앰)

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { LogStats } from "@/lib/stats";

/** 고른 연도 1~12월 조과 — 꺾은선 */
export function MonthlyTrendChart({ data }: { data: LogStats["monthlyTrend"] }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -24, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} tickFormatter={(l: string) => l.replace("월", "")} />
        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(v) => [`${v}마리`, "조과"]} />
        <Line type="monotone" dataKey="count" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
