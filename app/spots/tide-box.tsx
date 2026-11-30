"use client";

// 조석 정보 (국립해양조사원 조석예보, lib/tide-forecast.ts가 서버에서 붙여 줌)
//  - KeyFacts(key-facts.tsx)가 카드 위쪽에 물때·조차·물살·만조를 이미 보여 주므로
//  - 여기("자세히 보기" 안)는 겹치지 않는 것만: 예보지점·날짜, 간조 시각, 바닷물 높이(cm, ⓘ 기본수준면), 음력·셈법

import type { TideDayInfo, TideStrength } from "@/lib/spots-types";
import type { TideKind } from "@/lib/tide";
import { formatDateKeyShort } from "@/lib/date-utils";
import { InfoTip } from "./tide-info";

/** 물살 → 물때 설명 팝업에서 강조할 칸 (강함 ≈ 사리(대조기), 약함 ≈ 조금(소조기), 보통 ≈ 중간 물때) */
export const STRENGTH_KIND: Record<TideStrength, TideKind> = { 강함: "대조기", 보통: "중조기", 약함: "소조기" };

const DATUM_TEXT = "기본수준면(아주 낮은 물 높이)을 0으로 한 바닷물 높이예요. 수심이 아니에요.";

/** 432 → "약 4.3m", 15 → "약 15cm" */
export function formatRange(cm: number): string {
  return cm >= 100 ? `약 ${(cm / 100).toFixed(1)}m` : `약 ${cm}cm`;
}

/** 시각 목록 → "06:12 · 18:40" */
export const tideTimes = (events: { time: string }[]) =>
  events.length > 0 ? events.map((e) => e.time).join(" · ") : "-";
const heights = (events: { cm: number }[]) => events.map((e) => e.cm).join("·");

export default function TideDetails({ tideDay }: { tideDay: TideDayInfo }) {
  const t = tideDay;
  return (
    <div className="text-sm">
      <p className="font-semibold text-ink-800">
        🌗 조석{" "}
        <span className="font-normal text-ink-500 tabular-nums">
          · {formatDateKeyShort(t.date)} · {t.stationName} 예보지점
          {t.stationKm >= 5 ? ` (약 ${Math.round(t.stationKm)}km)` : ""}
        </span>
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-ink-500">간조</dt>
        <dd className="text-ink-800 tabular-nums">{tideTimes(t.lows)}</dd>
        <dt className="text-ink-500">
          <InfoTip label="바닷물 높이 설명 보기" text={DATUM_TEXT}>
            <span>바닷물 높이</span>
          </InfoTip>
        </dt>
        <dd className="self-center text-ink-800 tabular-nums">
          만조 {heights(t.highs) || "-"}cm · 간조 {heights(t.lows) || "-"}cm
        </dd>
        <dt className="text-ink-500">음력</dt>
        <dd className="text-ink-800 tabular-nums">
          {t.lunarDate} · {t.mulddaeStyle} 셈법
        </dd>
      </dl>
      {t.smallRange && (
        <p className="mt-2 text-xs text-ink-500">조차가 원래 작은 바다라 물살 영향 자체가 적어요.</p>
      )}
    </div>
  );
}
