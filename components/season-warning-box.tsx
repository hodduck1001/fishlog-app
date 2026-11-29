// 금어기 경고 박스 (빨강: 포획 금지 기간 / 노랑: 고시·지역에 따라 다름, 확인 필요)
// 경고 내용은 lib/season.ts의 getCatchSeasonWarning이 계산합니다.

import type { SeasonWarning } from "@/lib/season";

export default function SeasonWarningBox({ warning }: { warning: SeasonWarning | null }) {
  if (!warning) return null;

  const style =
    warning.level === "red"
      ? "border-danger-500 bg-danger-50 text-danger-800"
      : "border-caution-500 bg-caution-50 text-caution-900";

  return (
    <div className={`border-l-4 p-3 text-sm ${style}`}>
      <p className="font-bold">
        {warning.level === "red" ? "🚫" : "⚠️"} {warning.message}
      </p>
      {warning.regionNote && <p className="mt-1 text-xs">※ {warning.regionNote}</p>}
    </div>
  );
}
