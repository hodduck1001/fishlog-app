// "AI가 만든 내용"임을 알려주는 표시. 판별 결과·월간 리포트·포인트 추천 설명에 붙입니다.
// 연한 청록 바탕 + 테두리로 차분하지만 늘 눈에 띄게 둡니다.

export default function AiBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block self-start rounded-sm border border-sea-300 bg-sea-50 px-2 py-0.5 text-xs font-semibold text-sea-800">
      🤖 {children}
    </span>
  );
}
