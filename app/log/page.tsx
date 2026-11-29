// /log — 낚시 일지 페이지의 뼈대. 데이터를 불러와 보여주는 부분은 LogClient가 담당합니다.

import type { Metadata } from "next";
import Link from "next/link";
import LogClient from "./log-client";

export const metadata: Metadata = {
  title: "낚시 일지 | 피쉬로그",
};

export default function LogPage() {
  return (
    <div className="min-h-full flex-1 text-ink-900">
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <Link href="/" className="text-sm text-sea-700">
          ← 홈으로
        </Link>
        <div className="mt-3 flex items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">📒 낚시 일지</h1>
          <Link
            href="/log/new"
            className="rounded-lg bg-coral-400 px-4 py-2.5 font-bold text-ink-950 active:bg-coral-500"
          >
            + 기록하기
          </Link>
        </div>
        <LogClient />
      </main>
    </div>
  );
}
