"use client";
// "AI 월간 리포트" 버튼. 누르면 통계 숫자만 /api/report로 보내 2~3문장 요약을 받아 보여줍니다.

import { useState } from "react";
import type { LogStats } from "@/lib/stats";
import AiBadge from "@/components/ai-badge";

type ReportState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; summary: string }
  | { status: "error"; message: string };

export default function MonthlyReport({ stats }: { stats: LogStats }) {
  const [report, setReport] = useState<ReportState>({ status: "idle" });
  const hasData = stats.totalThisMonth > 0;

  async function handleClick() {
    setReport({ status: "loading" });
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stats }), // 사진·메모·위치 없이 통계 숫자만
      });
      const data: { summary?: string; error?: string } = await res.json();
      if (!res.ok || !data.summary) throw new Error(data.error);
      setReport({ status: "done", summary: data.summary });
    } catch (err) {
      setReport({
        status: "error",
        message:
          err instanceof Error && err.message
            ? err.message
            : "리포트를 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
      });
    }
  }

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
      <button
        type="button"
        onClick={handleClick}
        disabled={!hasData || report.status === "loading"}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-violet-600 font-bold text-white active:bg-violet-700 disabled:bg-slate-400"
      >
        {report.status === "loading" ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            AI가 이번 달을 정리하는 중…
          </>
        ) : (
          `✨ AI 월간 리포트${report.status === "done" ? " 다시 만들기" : ""}`
        )}
      </button>

      {!hasData && (
        <p className="mt-2 text-center text-xs text-slate-500">이번 달 기록이 생기면 만들 수 있어요.</p>
      )}

      {report.status === "done" && (
        <div className="mt-3 flex flex-col gap-2">
          <AiBadge>AI가 생성한 내용</AiBadge>
          <p className="text-sm leading-relaxed text-slate-800">{report.summary}</p>
        </div>
      )}
      {report.status === "error" && (
        <p className="mt-3 text-sm text-rose-700">😥 {report.message}</p>
      )}
    </div>
  );
}
