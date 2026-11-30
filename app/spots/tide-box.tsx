"use client";

// 조석 상자: 가장 가까운 조석 예보지점의 그날 조석
//  - 크게(두 줄): "오늘 물 높이 차이(조차): 약 5.1m" / "물살: 강한 편 앞으로 7일 기준" (물살 ⓘ = 7일 상대 비교 설명)
//  - 보통: 만조·간조 시각, 물때 한 줄 "12물 · 중간 물때" (ⓘ = 물때 설명) + 음력·셈법
//  - 작게(보조): 바닷물 높이 cm (ⓘ = 기본수준면 설명, 수심이 아님)
// 날짜는 카드 제목 줄(포인트) / "추천 날짜"(출항지)에 이미 있어서 여기서는 다시 쓰지 않음
// 데이터: 국립해양조사원 조석예보(고,저조) (lib/tide-forecast.ts가 서버에서 붙여 줌)

import type { TideDayInfo, TideStrength } from "@/lib/spots-types";
import { TIDE_LABEL, getTideKind, type TideKind } from "@/lib/tide";
import { getKstDateKeys } from "@/lib/date-utils";
import { InfoTip, TideHelpButton, TideHelpPopup, useTideHelp } from "./tide-info";

/**
 * 물살 표시 문구 (계산값 "강함/보통/약함"은 그대로, 화면에서는 상대 비교라는 걸 드러내게)
 * 물살은 같은 예보지점의 앞으로 7일 조차 중 위치(lib/tide-forecast.ts)라서 음력 물때와 어긋날 수 있음
 */
const STRENGTH_TEXT: Record<TideStrength, string> = { 강함: "강한 편", 보통: "보통", 약함: "약한 편" };

/** 조석으로 계산한 시기 → 물때 구분 (바다낚시지수 물때 값이 없을 때 씀) */
const PHASE_KIND: Record<TideDayInfo["phase"], TideKind> = {
  neap: "소조기",
  rising: "중조기",
  spring: "대조기",
  falling: "중조기",
};

/**
 * 물때 한 줄: 음력 물때 이름 + 물때 구분 → "12물 · 중간 물때", "7물 · 사리(대조기)"
 * 구분은 바다낚시지수 값(포인트 카드)을 먼저 쓰고, 없으면(출항지 카드) 조석 계산 시기로.
 * 이름이 "조금"이고 구분도 조금이면 "조금(소조기)" 하나로 (같은 말 두 번 X)
 */
function mulddaeLine(t: TideDayInfo, tide: string | null): { text: string; kind: TideKind } {
  const kind = getTideKind(tide) ?? PHASE_KIND[t.phase];
  if (t.mulddae === "조금" && kind === "소조기") return { text: TIDE_LABEL.소조기, kind };
  return { text: `${t.mulddae} · ${TIDE_LABEL[kind]}`, kind };
}

const STRENGTH_STYLE: Record<TideStrength, string> = {
  강함: "bg-indigo-600 text-white",
  보통: "bg-indigo-200 text-indigo-900",
  약함: "bg-white text-indigo-800 ring-1 ring-indigo-200",
};

const DATUM_TEXT = "기본수준면(아주 낮은 물 높이)을 0으로 한 바닷물 높이예요. 수심이 아니에요.";

/** 432 → "약 4.3m", 15 → "약 15cm" */
function formatRange(cm: number): string {
  return cm >= 100 ? `약 ${(cm / 100).toFixed(1)}m` : `약 ${cm}cm`;
}

const times = (events: { time: string }[]) => (events.length > 0 ? events.map((e) => e.time).join(" · ") : "-");
const heights = (events: { cm: number }[]) => events.map((e) => e.cm).join("·");

export default function TideBox({
  tideDay,
  tide = null,
}: {
  tideDay: TideDayInfo;
  tide?: string | null; // 바다낚시지수 물때 값 (포인트 카드만, 대조기/중조기/소조기)
}) {
  const { boxRef, help } = useTideHelp();
  const { boxRef: mulddaeRef, help: mulddaeHelp } = useTideHelp();
  const t = tideDay;
  const isToday = getKstDateKeys(1)[0] === t.date;
  const mulddae = mulddaeLine(t, tide);

  return (
    <div className="rounded-lg bg-indigo-50 p-3 text-sm">
      <p className="text-xs text-slate-500">
        🌗 조석 · {t.stationName} 예보지점
        {t.stationKm >= 5 ? ` (약 ${Math.round(t.stationKm)}km)` : ""}
      </p>

      {/* 크게: 조차 / 물살 — 두 줄로 나눠서 줄바꿈 때 "·"가 줄 맨 앞에 남지 않게 */}
      <div ref={boxRef} className="relative mt-1">
        <p className="text-base leading-snug font-bold text-slate-900">
          {isToday ? "오늘" : "이날"} 물 높이 차이(조차): {formatRange(t.rangeCm)}
        </p>
        {/* 물살은 음력 물때와 따로, 이 지점의 앞으로 7일 조차끼리 비교한 값이라 기준을 같이 씀 */}
        <p className="mt-1 text-base leading-snug font-bold text-slate-900">
          물살:{" "}
          <span className={`rounded-full px-2 py-0.5 text-sm ${STRENGTH_STYLE[t.strength]}`}>
            {STRENGTH_TEXT[t.strength]}
          </span>{" "}
          <span className="text-xs font-normal text-slate-500">앞으로 7일 기준</span>
          <TideHelpButton help={help} label="물살 설명 보기" />
        </p>
        <TideHelpPopup
          help={help}
          highlight={null}
          footnote="물살은 음력 물때(사리·조금)와 따로, 같은 예보지점의 앞으로 7일 조차 중 이날이 큰 편이면 '강한 편', 작은 편이면 '약한 편'으로 표시해요. 그래서 조금 무렵에도 '강한 편'이 나올 수 있어요."
        />
      </div>
      {t.smallRange && (
        <p className="mt-0.5 text-xs text-slate-500">조차가 원래 작은 바다라 물살 영향 자체가 적어요.</p>
      )}

      {/* 시각·물때 */}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="font-semibold text-slate-700">만조</dt>
        <dd className="text-slate-800">{times(t.highs)}</dd>
        <dt className="font-semibold text-slate-700">간조</dt>
        <dd className="text-slate-800">{times(t.lows)}</dd>
        <dt className="font-semibold text-slate-700">물때</dt>
        <dd className="text-slate-800">
          <div ref={mulddaeRef} className="relative">
            {mulddae.text}
            <TideHelpButton help={mulddaeHelp} label="물때 설명 보기" />
            <span className="text-xs text-slate-500">
              (음력 {t.lunarDate} · {t.mulddaeStyle} 셈법)
            </span>
            <TideHelpPopup help={mulddaeHelp} highlight={mulddae.kind} />
          </div>
        </dd>
      </dl>

      {/* 작게(보조): 바닷물 높이 cm */}
      <InfoTip label="바닷물 높이 설명 보기" text={DATUM_TEXT}>
        <span className="text-xs text-slate-500">
          바닷물 높이 · 만조 {heights(t.highs) || "-"}cm / 간조 {heights(t.lows) || "-"}cm
        </span>
      </InfoTip>
    </div>
  );
}
