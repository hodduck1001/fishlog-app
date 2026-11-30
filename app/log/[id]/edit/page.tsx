// /log/[id]/edit — 기록 수정 페이지. [id] 자리에 기록의 id가 들어옵니다 (예: /log/3f2a.../edit)
// Next 16(cacheComponents)에서는 주소의 값(params)을 <Suspense> 안에서 꺼내야
// 페이지 뼈대를 미리 만들어 둘 수 있습니다. (공식 문서 권장 방식)

import { Suspense } from "react";
import type { Metadata } from "next";
import PageShell from "@/components/page-shell";
import EditCatch from "./edit-catch";

export const metadata: Metadata = {
  title: "기록 수정 | 피쉬로그",
};

export default function EditCatchPage({ params }: PageProps<"/log/[id]/edit">) {
  return (
    <PageShell title="✏️ 기록 수정" back={{ href: "/log", label: "낚시 일지로" }}>
      <Suspense fallback={<p className="py-6 text-center text-ink-500">불러오는 중…</p>}>
        <EditLoader params={params} />
      </Suspense>
    </PageShell>
  );
}

async function EditLoader({ params }: Pick<PageProps<"/log/[id]/edit">, "params">) {
  const { id } = await params;
  return <EditCatch id={id} />;
}
