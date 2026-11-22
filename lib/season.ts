// 금어기 판정 로직. AI가 아니라 "코드"가 오늘 날짜와 species.json을 비교해서 계산합니다.
// (법적인 정보는 AI가 지어내면 안 되기 때문)

import type { ClosedSeason } from "@/lib/species";

export type SeasonStatus = {
  /** 오늘이 금어기 기간 안에 있으면 true → 빨간 경고 */
  isClosedToday: boolean;
  /** 고시에 따라 달라지는 어종이면 true → 노란 "확인 필요" 표시 */
  needsCheck: boolean;
  /** 법정 금어기 자체가 없는 어종이면 true */
  noRule: boolean;
  /** 화면에 보여줄 기간 문구 (예: "5월 1일 ~ 5월 31일") */
  periodText: string | null;
  /** 지역 예외 등 참고 문구 */
  regionNote: string | null;
};

/** 오늘 날짜를 한국 시간 기준 "MM-DD" 문자열로 만들기 */
export function getTodayMMDD(now: Date = new Date()): string {
  // en-CA 형식은 "2026-11-22"처럼 나옴 → 뒤의 "11-22"만 사용
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return ymd.slice(5);
}

/** "05-01" → "5월 1일" */
function toKoreanDate(mmdd: string): string {
  const [m, d] = mmdd.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** today가 start~end 사이인지 ("MM-DD"는 글자 순서 = 날짜 순서라 문자열 비교 가능) */
function isWithin(today: string, start: string, end: string): boolean {
  if (start <= end) return start <= today && today <= end;
  // 연도를 넘는 기간(예: 12-01 ~ 02-28)도 대비
  return today >= start || today <= end;
}

/** 금어기 상태 계산. today는 "MM-DD" 형식 */
export function getSeasonStatus(
  closed: ClosedSeason | null,
  today: string,
): SeasonStatus {
  if (closed === null) {
    return {
      isClosedToday: false,
      needsCheck: false,
      noRule: true,
      periodText: null,
      regionNote: null,
    };
  }

  const hasPeriod = closed.start !== null && closed.end !== null;

  return {
    isClosedToday: hasPeriod && isWithin(today, closed.start!, closed.end!),
    needsCheck: closed.variable,
    noRule: false,
    periodText: hasPeriod
      ? `${toKoreanDate(closed.start!)} ~ ${toKoreanDate(closed.end!)}`
      : null,
    regionNote: closed.region_note,
  };
}
