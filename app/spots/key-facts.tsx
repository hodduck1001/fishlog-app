"use client";

// 추천 카드 위쪽의 핵심 숫자 4칸: 물때 · 조차·물살 · 만조 · 걸리는 시간 (없는 값은 칸을 뺌)
//  - 물때는 음력 물때와 바다낚시지수 물때를 한 표기로 합침: "4물 · 중간 물때", "7물 · 사리(대조기)"
//  - 물때·물살 ⓘ 설명 팝업은 여기서만 열림 ("자세히 보기"에서 같은 값을 다시 보여 주지 않음)

import type { DriveInfo, TideDayInfo } from "@/lib/spots-types";
import { TIDE_LABEL, getTideKind, mulddaeLabel } from "@/lib/tide";
import { formatDuration, getTravel } from "@/lib/travel";
import { STRENGTH_KIND, formatRange, tideTimes } from "./tide-box";
import { TideHelpButton, TideHelpPopup, useTideHelp } from "./tide-info";

/** "4물 · 중간 물때" (조석 정보가 없으면 바다낚시지수 물때만, 둘 다 없으면 null) */
export function mulddaeText(tideDay: TideDayInfo | null, tide: string | null): string | null {
  const kind = getTideKind(tide);
  const kindText = kind ? TIDE_LABEL[kind] : null;
  if (!tideDay) return kindText;
  const name = tideDay.mulddae; // "4물" / "조금" / "무시"
  if (!kindText) return mulddaeLabel(name);
  if (name === "조금" && kind === "소조기") return kindText; // "조금 · 조금(소조기)"처럼 겹치지 않게
  return `${name} · ${kindText}`;
}

export default function KeyFacts({
  tideDay,
  tide = null,
  distanceKm,
  drive,
}: {
  tideDay: TideDayInfo | null;
  tide?: string | null; // 바다낚시지수 API 물때 (대조기/중조기/소조기)
  distanceKm: number | null;
  drive: DriveInfo | null;
}) {
  const { boxRef: mulddaeRef, help: mulddaeHelp } = useTideHelp();
  const { boxRef: strengthRef, help: strengthHelp } = useTideHelp();
  const travel = getTravel(distanceKm, drive);
  const mulddae = mulddaeText(tideDay, tide);
  // 팝업에서 강조할 물때: 바다낚시지수 값이 있으면 그것, 없으면 물살 세기로 어림
  const kind = getTideKind(tide) ?? (tideDay ? STRENGTH_KIND[tideDay.strength] : null);

  if (!mulddae && !tideDay && !travel) return null;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-ink-200 py-3">
      {mulddae && (
        <div ref={mulddaeRef} className="relative min-w-0">
          <dt className="text-xs text-ink-500">
            물때
            <TideHelpButton help={mulddaeHelp} label="물때 설명 보기" />
          </dt>
          <dd className="font-semibold text-ink-900 tabular-nums">{mulddae}</dd>
          <TideHelpPopup help={mulddaeHelp} highlight={kind} />
        </div>
      )}
      {tideDay && (
        <div ref={strengthRef} className="relative min-w-0">
          <dt className="text-xs text-ink-500">
            조차 · 물살
            <TideHelpButton help={strengthHelp} label="물살 설명 보기" />
          </dt>
          <dd className="font-semibold text-ink-900 tabular-nums">
            {formatRange(tideDay.rangeCm)} · {tideDay.strength}
          </dd>
          <TideHelpPopup
            help={strengthHelp}
            highlight={STRENGTH_KIND[tideDay.strength]}
            highlightLabel="이날 물살"
            align="right"
            footnote="물살은 예보지점마다 조차 크기가 달라서, 같은 지점의 7일 조차 중 이날이 큰 편이면 강함, 작은 편이면 약함으로 정해요."
          />
        </div>
      )}
      {tideDay && (
        <div className="min-w-0">
          <dt className="text-xs text-ink-500">만조</dt>
          <dd className="font-semibold text-ink-900 tabular-nums">{tideTimes(tideDay.highs)}</dd>
        </div>
      )}
      {travel && (
        <div className="min-w-0">
          <dt className="text-xs text-ink-500">{drive?.status === "island" ? "걸리는 시간(차+배)" : "걸리는 시간"}</dt>
          <dd className="font-semibold text-sea-800 tabular-nums">
            {travel.estimated ? "약 " : ""}
            {formatDuration(travel.minutes)}
          </dd>
        </div>
      )}
    </dl>
  );
}
