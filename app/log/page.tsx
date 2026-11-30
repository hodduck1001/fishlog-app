// /log — 낚시 일지 페이지의 뼈대. 데이터를 불러와 보여주는 부분은 LogClient가 담당합니다.

import type { Metadata } from "next";
import Link from "next/link";
import PageShell from "@/components/page-shell";
import LogClient from "./log-client";

export const metadata: Metadata = {
  title: "낚시 일지 | 피쉬로그",
};

export default function LogPage() {
  return (
    <PageShell
      title="📒 낚시 일지"
      action={
        <Link
          href="/log/new"
          className="shrink-0 rounded-lg bg-coral-400 px-4 py-3 font-bold text-ink-950 active:bg-coral-500"
        >
          + 기록하기
        </Link>
      }
    >
      <LogClient />
    </PageShell>
  );
}
