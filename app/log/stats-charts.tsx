"use client";
// Recharts로 그리는 그래프 두 개. (그래프는 브라우저 화면 크기를 재야 해서 클라이언트 컴포넌트)

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CountItem, LogStats } from "@/lib/stats";

/** 이번 달 어종별 마릿수 — 가로 막대 (휴대폰에서도 한글 어종명이 겹치지 않게) */
export function SpeciesBarChart({ data }: { data: CountItem[] }) {
  const height = Math.max(120, data.length * 36);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 32, left: 0, bottom: 0 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="name" width={72} tick={{ fontSize: 12 }} tickLine={false} />
        <Bar dataKey="count" fill="#0284c7" radius={[0, 4, 4, 0]} barSize={20}>
          {/* 막대 끝에 "3마리" 표시 */}
          <LabelList dataKey="count" position="right" formatter={(v) => `${v}마리`} fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** 최근 6개월 월별 조과 — 꺾은선 */
export function MonthlyTrendChart({ data }: { data: LogStats["monthlyTrend"] }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -24, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(v) => [`${v}마리`, "조과"]} />
        <Line type="monotone" dataKey="count" stroke="#059669" strokeWidth={2} dot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
