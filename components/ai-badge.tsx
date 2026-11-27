// "AI가 만든 내용"임을 알려주는 보라색 배지. 판별 결과·월간 리포트에 붙입니다.

export default function AiBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block self-start rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">
      🤖 {children}
    </span>
  );
}
