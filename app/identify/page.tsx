// /identify 주소로 들어오면 보이는 페이지.
// 이 파일은 서버 컴포넌트(페이지 제목 등 설정)이고, 실제로 움직이는 화면은 IdentifyClient가 담당합니다.

import type { Metadata } from "next";
import PageShell from "@/components/page-shell";
import IdentifyClient from "./identify-client";

export const metadata: Metadata = {
  title: "어종 판별하기 | 피쉬로그",
};

export default function IdentifyPage() {
  return (
    <PageShell
      title="🎣 어종 판별하기"
      description="잡은 물고기 사진을 올리면 AI가 어종을 알려주고, 금어기·금지체장·추천 채비까지 안내해 드려요."
    >
      <IdentifyClient />
    </PageShell>
  );
}
