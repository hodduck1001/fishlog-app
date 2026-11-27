// 금어기 판정 로직. AI가 아니라 "코드"가 날짜와 species.json의 closed_season을 비교해서 계산합니다.
// (법적인 정보는 AI가 지어내면 안 되기 때문)
// 이 파일 하나를 세 곳이 같이 씁니다.
//  - /identify 어종 카드: "오늘" 기준 금어기 표시          → getSeasonStatus
//  - /log/new 기록 화면: "잡은 날짜" 기준 경고             → getCatchSeasonWarning
//  - /log 일지 카드: 금어기 중 잡은 기록이면 ⚠️ 배지        → getCatchSeasonWarning

import type { ClosedSeason, Species } from "@/lib/species";
import { toKstMMDD } from "@/lib/date-utils";

export type SeasonStatus = {
  /** 기준 날짜가 금어기 기간(start~end) 안에 있으면 true */
  inPeriod: boolean;
  /** 고시에 따라 달라지는 어종이면 true → 노란 "확인 필요" 표시 */
  needsCheck: boolean;
  /** 법정 금어기 자체가 없는 어종이면 true */
  noRule: boolean;
  /** 화면에 보여줄 기간 문구 (예: "5월 1일 ~ 5월 31일") */
  periodText: string | null;
  /** 짧은 기간 문구 (예: "05/01~05/31") */
  periodShort: string | null;
  /** 지역 예외 등 참고 문구 */
  regionNote: string | null;
};

/** 오늘 날짜를 한국 시간 기준 "MM-DD" 문자열로 만들기 */
export function getTodayMMDD(now: Date = new Date()): string {
  return toKstMMDD(now);
}

/** "05-01" → "5월 1일" */
function toKoreanDate(mmdd: string): string {
  const [m, d] = mmdd.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** date가 start~end 사이인지 ("MM-DD"는 글자 순서 = 날짜 순서라 문자열 비교 가능) */
function isWithin(date: string, start: string, end: string): boolean {
  if (start <= end) return start <= date && date <= end;
  // 연도를 넘는 기간(예: 12-01 ~ 02-28)도 대비
  return date >= start || date <= end;
}

/** 금어기 상태 계산 (기본 함수). mmdd는 기준 날짜 "MM-DD" */
export function getSeasonStatus(closed: ClosedSeason | null, mmdd: string): SeasonStatus {
  if (closed === null) {
    return {
      inPeriod: false,
      needsCheck: false,
      noRule: true,
      periodText: null,
      periodShort: null,
      regionNote: null,
    };
  }

  const hasPeriod = closed.start !== null && closed.end !== null;

  return {
    inPeriod: hasPeriod && isWithin(mmdd, closed.start!, closed.end!),
    needsCheck: closed.variable,
    noRule: false,
    periodText: hasPeriod
      ? `${toKoreanDate(closed.start!)} ~ ${toKoreanDate(closed.end!)}`
      : null,
    periodShort: hasPeriod
      ? `${closed.start!.replace("-", "/")}~${closed.end!.replace("-", "/")}`
      : null,
    regionNote: closed.region_note,
  };
}

// ── 조과 기록용 경고 ─────────────────────────────────────────────────

export type SeasonWarning = {
  /** red: 확실한 금어기 / yellow: 고시·지역에 따라 다름, 확인 필요 */
  level: "red" | "yellow";
  /** 경고 문구 */
  message: string;
  /** 지역 예외 등 함께 보여줄 참고 문구 */
  regionNote: string | null;
  /** 실제로 기간 안에 잡은 기록인지 (일지 카드 ⚠️ 배지용) */
  inPeriod: boolean;
};

/**
 * "잡은 날짜" 기준 금어기 경고. 경고할 게 없으면 null
 *  - 고정 기간(variable=false) 안      → 빨강 "이 날짜는 ○○ 금어기(MM/DD~MM/DD)예요. 포획 금지 기간입니다"
 *  - 변동 기간(variable=true) 기본 기간 안 → 노랑 "기본 금어기 기간(MM/DD~MM/DD)이에요. …확인하세요"
 *  - 기간 없이 고시로만 정해짐(고등어)  → 노랑 "고시에 따라 금어기가 정해져요" (날짜와 상관없이 안내)
 */
export function getCatchSeasonWarning(
  species: Species | undefined,
  caughtAt: Date,
): SeasonWarning | null {
  if (!species || Number.isNaN(caughtAt.getTime())) return null;
  const closed = species.closed_season;
  if (closed === null) return null;

  const status = getSeasonStatus(closed, toKstMMDD(caughtAt));

  // 기간(start/end)이 없고 고시로만 정해지는 경우 (예: 고등어)
  if (status.periodShort === null) {
    return {
      level: "yellow",
      message: "고시에 따라 금어기가 정해져요",
      regionNote: status.regionNote,
      inPeriod: false,
    };
  }

  if (!status.inPeriod) return null; // 기간 밖이면 경고 없음

  if (closed.variable) {
    return {
      level: "yellow",
      message: `기본 금어기 기간(${status.periodShort})이에요. 지역·고시에 따라 다를 수 있으니 확인하세요`,
      regionNote: status.regionNote,
      inPeriod: true,
    };
  }

  return {
    level: "red",
    message: `이 날짜는 ${species.name_ko} 금어기(${status.periodShort})예요. 포획 금지 기간입니다`,
    regionNote: status.regionNote,
    inPeriod: true,
  };
}
