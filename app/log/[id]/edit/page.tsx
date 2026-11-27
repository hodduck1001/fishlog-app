// /log/[id]/edit — 기록 수정 페이지. [id] 자리에 기록의 id가 들어옵니다 (예: /log/3f2a.../edit)
// Next 16(cacheComponents)에서는 주소의 값(params)을 <Suspense> 안에서 꺼내야
// 페이지 뼈대를 미리 만들어 둘 수 있습니다. (공식 문서 권장 방식)

import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import EditCatch from "./edit-catch";

export const metadata: Metadata = {
  title: "기록 수정 | 피쉬로그",
};

export default function EditCatchPage({ params }: PageProps<"/log/[id]/edit">) {
  return (
    <div className="min-h-full flex-1 bg-sky-50 text-slate-900">
      <main className="mx-auto w-full max-w-md px-4 py-6">
        <Link href="/log" className="text-sm text-sky-700">
          ← 낚시 일지로
        </Link>
        <h1 className="mt-3 text-2xl font-bold">✏️ 기록 수정</h1>
        <Suspense fallback={<p className="mt-10 text-center text-slate-500">불러오는 중…</p>}>
          <EditLoader params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function EditLoader({ params }: Pick<PageProps<"/log/[id]/edit">, "params">) {
  const { id } = await params;
  return <EditCatch id={id} />;
}
