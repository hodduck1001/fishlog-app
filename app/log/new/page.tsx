// /log/new — 조과 기록하기 페이지의 뼈대. 실제 입력 폼은 CatchForm이 담당합니다(수정 화면과 공용).

import type { Metadata } from "next";
import Link from "next/link";
import CatchForm from "../catch-form";

export const metadata: Metadata = {
  title: "조과 기록하기 | 피쉬로그",
};

export default function NewCatchPage() {
  return (
    <div className="min-h-full flex-1 bg-sky-50 text-slate-900">
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <Link href="/log" className="text-sm text-sky-700">
          ← 낚시 일지로
        </Link>
        <h1 className="mt-3 text-2xl font-bold">📝 조과 기록하기</h1>
        <p className="mt-1 text-sm text-slate-600">
          사진을 올리면 어종·날짜·위치를 자동으로 채워 드려요.
        </p>
        <CatchForm />
      </main>
    </div>
  );
}
