import type { Metadata, Viewport } from "next";
// Pretendard (한글 변수 글꼴): 화면에 실제로 나온 글자 조각만 내려받는 dynamic subset 버전
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "피쉬로그",
  description: "AI 어종 판별과 금어기·금지체장 안내",
};

export const viewport: Viewport = {
  themeColor: "#e0f4fe", // 배경 맨 위(canvas-top)와 같은 색 — 휴대폰 주소창이 화면과 이어져 보이게
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
