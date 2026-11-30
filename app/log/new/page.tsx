// /log/new — 조과 기록하기 페이지의 뼈대. 실제 입력 폼은 CatchForm이 담당합니다(수정 화면과 공용).
// /identify에서 "일지에 기록하기"로 오면 ?h=번호 로 넘겨받은 값을 채워서 시작 (new-catch-form.tsx)

import type { Metadata } from "next";
import { Suspense } from "react";
import PageShell from "@/components/page-shell";
import NewCatchForm from "./new-catch-form";

export const metadata: Metadata = {
  title: "조과 기록하기 | 피쉬로그",
};

export default function NewCatchPage() {
  return (
    <PageShell
      title="📝 조과 기록하기"
      description="사진을 올리면 어종·날짜·위치를 자동으로 채워 드려요."
      back={{ href: "/log", label: "낚시 일지로" }}
    >
      {/* 주소의 ?h= 와 브라우저 저장소를 읽는 부분은 브라우저에서만 그림 */}
      <Suspense fallback={<p className="text-sm text-ink-500">기록 폼을 준비하는 중…</p>}>
        <NewCatchForm />
      </Suspense>
    </PageShell>
  );
}
