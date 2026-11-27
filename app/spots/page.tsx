// /spots — AI 맞춤형 낚시 포인트 추천 페이지의 뼈대. 실제 대화·추천 화면은 SpotsClient가 담당합니다.

import type { Metadata } from "next";
import Link from "next/link";
import SpotsClient from "./spots-client";

export const metadata: Metadata = {
  title: "포인트 추천 | 피쉬로그",
};

export default function SpotsPage() {
  return (
    <div className="min-h-full flex-1 bg-sky-50 text-slate-900">
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <Link href="/" className="text-sm text-sky-700">
          ← 홈으로
        </Link>
        <h1 className="mt-3 text-2xl font-bold">📍 포인트 추천</h1>
        <p className="mt-1 text-sm text-slate-600">
          어종·기간·장소를 말하면 바다낚시지수로 가까운 포인트를 골라 공략법까지 알려 드려요.
        </p>
        <SpotsClient />
      </main>
    </div>
  );
}
