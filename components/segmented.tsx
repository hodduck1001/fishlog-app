"use client";
// 전환 버튼 한 줄 (같은 모양으로 통일: 일지의 날짜별/어종별/지역별, 통계 랭킹의 포인트/선사·연간/월간)
// 선택된 칸은 연한 청록 바탕 + aria-pressed로 화면 낭독기에도 알림

export default function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  label?: string; // 화면 낭독기용 묶음 이름
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid rounded-lg border border-ink-200 bg-surface p-1 text-sm"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-pressed={value === t.key}
          onClick={() => onChange(t.key)}
          className={`min-h-9 rounded-md px-2 font-semibold ${
            value === t.key ? "bg-sea-100 text-sea-900" : "text-ink-600 hover:bg-ink-50"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
