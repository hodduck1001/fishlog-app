// 물때 이름 계산: 음력 날짜 → 1물~14물·조금·무시 (순수 계산, 서버·화면 공용)
//
// 물때는 달의 모양(음력 날짜)으로 정하는 이름이에요. 한국에는 두 가지 셈법이 함께 쓰여요.
// (바다타임 "물때표 계산법" 표 기준, 2026-11-27 확인)
//
//   음력      1   2   3   4   5   6   7   8    9    10  11  12  13  14  15
//   서해식    7물 8물 9물 10물 11물 12물 13물 조금 무시 1물 2물 3물 4물 5물 6물   (7물때식)
//   남해식    8물 9물 10물 11물 12물 13물 14물 조금 1물 2물 3물 4물 5물 6물 7물   (8물때식)
//
//  - 음력 16~30일은 1~15일과 같은 순서로 다시 반복 (16일 = 1일과 같은 물때)
//  - 서해식에는 조금 다음 날 '무시'가 있고, 남해식은 조금 다음 날이 바로 1물
//    → 그래서 같은 날이라도 남해식 숫자가 서해식보다 1 커요 (서해 7물 = 남해 8물)
//  - 서해는 7물때식, 남해·동해(그리고 제주)는 8물때식을 씀
//  - 물살이 가장 센 사리는 보름·그믐 1~3일 뒤, 가장 약한 조금은 음력 8일·23일 무렵
//  - 물때 이름은 달 모양으로 정한 '달력'이라 실제 물 높이와 하루 이틀 어긋날 수 있음
//    → 이 앱은 물살 세기를 물때 이름이 아니라 그날 실제 조차(조석예보 API)로 판정함 (lib/tide-forecast.ts)

import KoreanLunarCalendar from "korean-lunar-calendar";
import type { LatLng } from "@/lib/geo";

/** 서해: 7물때식 / 남해: 8물때식 (남해·동해·제주) */
export type MulddaeStyle = "서해" | "남해";

/**
 * 물때 단계 (15일 주기 안에서 어디쯤인지) — 날짜 점수(lib/tide-score.ts)에서 씀
 *  - neap: 조금(소조기) 전후 (음력 7~10일, 22~25일)
 *  - rising: 중간 물때, 물살이 세지는 중 (음력 11~13일, 26~28일)
 *  - spring: 사리(대조기) 전후 (음력 14~3일, 29~18일)
 *  - falling: 중간 물때, 사리 뒤 물살이 약해지는 중 (음력 4~6일, 19~21일)
 * 표기는 lib/tide.ts와 같은 규칙: 괄호 앞이 낚시인이 쓰는 말 (2026-11-29 요청)
 */
export type TidePhase = "neap" | "rising" | "spring" | "falling";

export const PHASE_LABEL: Record<TidePhase, string> = {
  neap: "조금(소조기) 전후",
  rising: "중간 물때(물살 세지는 중)",
  spring: "사리(대조기) 전후",
  falling: "중간 물때(사리 뒤, 물살 약해지는 중)",
};

/**
 * 좌표로 서해/남해 셈법 고르기 (대략적인 경계)
 *  - 위도 34도 아래(제주·추자도)는 남해식
 *  - 위도 34도 이상이면서 경도 126.6도 서쪽(목포·진도·흑산도·땅끝까지),
 *    또는 위도 35도 이상이면서 경도 127.3도 서쪽(인천·평택·태안·보령·군산)이면 서해식
 *  - 그 밖(완도·고흥 동쪽 남해안, 동해안)은 남해식
 */
export function mulddaeStyleOf(point: LatLng): MulddaeStyle {
  if (point.lat < 34) return "남해";
  if (point.lng < 126.6 || (point.lat >= 35 && point.lng < 127.3)) return "서해";
  return "남해";
}

export type Mulddae = {
  name: string; // "7물", "조금", "무시"
  style: MulddaeStyle;
  lunarDate: string; // "10.19" (윤달이면 "윤10.19")
  phase: TidePhase;
};

/** "YYYY-MM-DD"(양력) → 음력 { month, day, leap } (korean-lunar-calendar: 한국천문연구원 음력 기준) */
function toLunar(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const cal = new KoreanLunarCalendar();
  if (!cal.setSolarDate(y, m, d)) throw new Error(`음력 변환 실패: ${dateKey}`);
  const lunar = cal.getLunarCalendar();
  return { month: lunar.month, day: lunar.day, leap: Boolean(lunar.intercalation) };
}

/** 15일 주기 안의 날 (음력 1·16일 = 1, … 15·30일 = 15) */
function cycleDayOf(lunarDay: number): number {
  return ((lunarDay - 1) % 15) + 1;
}

function phaseOf(cycleDay: number): TidePhase {
  if (cycleDay >= 7 && cycleDay <= 10) return "neap";
  if (cycleDay >= 11 && cycleDay <= 13) return "rising";
  if (cycleDay >= 4 && cycleDay <= 6) return "falling";
  return "spring"; // 14, 15, 1, 2, 3
}

/** 날짜 + 셈법 → 물때 (화면 표기는 lib/tide.ts의 mulddaeLabel: "조금" → "조금(소조기)") */
export function getMulddae(dateKey: string, style: MulddaeStyle): Mulddae {
  const lunar = toLunar(dateKey);
  const c = cycleDayOf(lunar.day);
  let name: string;
  if (c === 8) name = "조금";
  else if (style === "서해") name = c === 9 ? "무시" : c <= 7 ? `${c + 6}물` : `${c - 9}물`;
  else name = c <= 7 ? `${c + 7}물` : `${c - 8}물`;
  return {
    name,
    style,
    lunarDate: `${lunar.leap ? "윤" : ""}${lunar.month}.${lunar.day}`,
    phase: phaseOf(c),
  };
}
