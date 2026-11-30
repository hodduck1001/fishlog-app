// /spots — AI 맞춤형 낚시 포인트 추천 페이지의 뼈대. 실제 대화·추천 화면은 SpotsClient가 담당합니다.

import type { Metadata } from "next";
import PageShell from "@/components/page-shell";
import SpotsClient from "./spots-client";

export const metadata: Metadata = {
  title: "포인트 추천 | 피쉬로그",
};

export default function SpotsPage() {
  return (
    <PageShell
      title="📍 포인트 추천"
      description="어종·기간·장소를 말하면 바다낚시지수로 가까운 포인트를 골라 공략법까지 알려 드려요."
    >
      <SpotsClient />
    </PageShell>
  );
}
