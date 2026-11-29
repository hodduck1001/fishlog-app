"use client";

// 조석 정보: 가장 가까운 조석 예보지점의 그날 조석 (카드의 "자세히 보기" 안, 박스 없이)
//  - 크게: "오늘 물 높이 차이(조차): 약 5.1m · 물살 강함" (물살 ⓘ = 사리·조금 설명)
//  - 보통: 만조·간조 시각, 음력 물때
//  - 작게(보조): 바닷물 높이 cm (ⓘ = 기본수준면 설명, 수심이 아님)
// 데이터: 국립해양조사원 조석예보(고,저조) (lib/tide-forecast.ts가 서버에서 붙여 줌)

import type { TideDayInfo, TideStrength } from "@/lib/spots-types";
import { mulddaeLabel, type TideKind } from "@/lib/tide";
import { formatDateKeyShort, getKstDateKeys } from "@/lib/date-utils";
import { InfoTip, TideHelpButton, TideHelpPopup, useTideHelp } from "./tide-info";

/** 물살 → 팝업에서 강조할 칸 (강함 ≈ 사리(대조기), 약함 ≈ 조금(소조기), 보통 ≈ 중간 물때) */
const STRENGTH_KIND: Record<TideStrength, TideKind> = { 강함: "대조기", 보통: "중조기", 약함: "소조기" };

const STRENGTH_STYLE: Record<TideStrength, string> = {
  강함: "bg-sea-300 text-sea-950",
  보통: "bg-sea-100 text-sea-900",
  약함: "bg-surface text-sea-800 ring-1 ring-sea-200",
};

const DATUM_TEXT = "기본수준면(아주 낮은 물 높이)을 0으로 한 바닷물 높이예요. 수심이 아니에요.";

/** 432 → "약 4.3m", 15 → "약 15cm" */
export function formatRange(cm: number): string {
  return cm >= 100 ? `약 ${(cm / 100).toFixed(1)}m` : `약 ${cm}cm`;
}

const times = (events: { time: string }[]) => (events.length > 0 ? events.map((e) => e.time).join(" · ") : "-");
const heights = (events: { cm: number }[]) => events.map((e) => e.cm).join("·");

export default function TideBox({ tideDay }: { tideDay: TideDayInfo }) {
  const { boxRef, help } = useTideHelp();
  const t = tideDay;
  const isToday = getKstDateKeys(1)[0] === t.date;

  return (
    <div className="text-sm">
      <p className="text-xs text-ink-500">
        🌗 조석 · {formatDateKeyShort(t.date)} · {t.stationName} 예보지점
        {t.stationKm >= 5 ? ` (약 ${Math.round(t.stationKm)}km)` : ""}
      </p>

      {/* 크게: 조차 + 물살 */}
      <div ref={boxRef} className="relative mt-1">
        <p className="text-base leading-snug font-bold text-ink-900 tabular-nums">
          {isToday ? "오늘" : "이날"} 물 높이 차이(조차): {formatRange(t.rangeCm)} ·{" "}
          {/* "물살 [약함] ⓘ"는 줄이 바뀌어도 한 덩어리로 */}
          <span className="whitespace-nowrap">
            물살{" "}
            <span className={`rounded-sm px-1.5 py-0.5 text-sm ${STRENGTH_STYLE[t.strength]}`}>{t.strength}</span>
            <TideHelpButton help={help} label="물살 설명 보기" />
          </span>
        </p>
        <TideHelpPopup
          help={help}
          highlight={STRENGTH_KIND[t.strength]}
          highlightLabel="이날 물살"
          footnote="물살은 예보지점마다 조차 크기가 달라서, 같은 지점의 7일 조차 중 이날이 큰 편이면 강함, 작은 편이면 약함으로 정해요."
        />
      </div>
      {t.smallRange && (
        <p className="mt-0.5 text-xs text-ink-500">조차가 원래 작은 바다라 물살 영향 자체가 적어요.</p>
      )}

      {/* 시각·물때 */}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="font-semibold text-ink-700">만조</dt>
        <dd className="text-ink-800 tabular-nums">{times(t.highs)}</dd>
        <dt className="font-semibold text-ink-700">간조</dt>
        <dd className="text-ink-800 tabular-nums">{times(t.lows)}</dd>
        <dt className="font-semibold text-ink-700">물때</dt>
        <dd className="text-ink-800">
          {mulddaeLabel(t.mulddae)}
          <span className="text-xs text-ink-500">
            {" "}
            (음력 {t.lunarDate} · {t.mulddaeStyle} 셈법)
          </span>
        </dd>
      </dl>

      {/* 작게(보조): 바닷물 높이 cm */}
      <InfoTip label="바닷물 높이 설명 보기" text={DATUM_TEXT}>
        <span className="text-xs text-ink-500 tabular-nums">
          바닷물 높이 · 만조 {heights(t.highs) || "-"}cm / 간조 {heights(t.lows) || "-"}cm
        </span>
      </InfoTip>
    </div>
  );
}
