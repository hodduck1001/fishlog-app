// 금어기 판정 로직. AI가 아니라 "코드"가 날짜와 species.json의 closed_season을 비교해서 계산합니다.
// (법적인 정보는 AI가 지어내면 안 되기 때문)
// 이 파일 하나를 여러 곳이 같이 씁니다.
//  - /identify 어종 카드: "오늘" 기준 금어기 표시          → getSeasonStatus
//  - /log/new 기록 화면: "잡은 날짜" 기준 경고             → getCatchSeasonWarning
//  - /log 일지 카드: 금어기 중 잡은 기록이면 ⚠️ 배지        → getCatchSeasonWarning
//  - /spots 낚시지수 없는 어종 안내: 요청 기간이 제철인지·금어기인지 → getPeakSeasonFit, getClosedSeasonFit
//  - /log/new 잡은 날짜 아래 상시 안내: 이 어종에 금어기가 있는지     → getClosedSeasonNotice

import type { ClosedSeason, Species } from "@/lib/species";
import { dateKeyToNoon, formatDateKeyShort, toKstMMDD } from "@/lib/date-utils";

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

/**
 * date가 금어기 start~end 사이인지 ("MM-DD"는 글자 순서 = 날짜 순서라 문자열 비교 가능)
 *  - start ≤ end  (참조기 07-01~07-31, 쥐노래미 11-01~12-31) → start ≤ date ≤ end
 *  - start > end  (문치가자미 12-01~01-31) → 연말~연초에 걸친 기간
 *                 = 12/01~12/31 또는 01/01~01/31 → date ≥ start 이거나 date ≤ end
 */
export function isWithin(date: string, start: string, end: string): boolean {
  if (start <= end) return start <= date && date <= end;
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

// ── 포인트 추천(낚시지수가 없는 어종)용: 요청 기간이 제철인지 · 금어기인지 ──────────

export type PeakSeasonFit = { status: "in" | "partial" | "out"; text: string };

/** 요청 날짜들("YYYY-MM-DD")의 달이 제철 달(species.season_months)과 맞는지 */
export function getPeakSeasonFit(species: Species, dateKeys: string[]): PeakSeasonFit {
  const months = [...new Set(dateKeys.map((d) => Number(d.slice(5, 7))))];
  const inMonths = months.filter((m) => species.season_months.includes(m));
  const outMonths = months.filter((m) => !species.season_months.includes(m));
  const label = (ms: number[]) => ms.map((m) => `${m}월`).join("·");
  if (outMonths.length === 0) return { status: "in", text: `${label(inMonths)}은 제철이에요` };
  if (inMonths.length === 0) {
    return { status: "out", text: `${label(outMonths)}은 제철이 아니에요. 출조 배가 적거나 조과가 낮을 수 있어요` };
  }
  return { status: "partial", text: `${label(inMonths)}은 제철, ${label(outMonths)}은 제철이 아니에요` };
}

export type ClosedSeasonFit = {
  level: "none" | "open" | "yellow" | "red";
  text: string;
  note: string | null; // 지역 예외 등 참고 문구
};

/** 요청 날짜들의 금어기 상태 한 줄 요약 (빨강 = 일부 날짜가 금어기, 노랑 = 고시 확인 필요) */
export function getClosedSeasonFit(species: Species, dateKeys: string[]): ClosedSeasonFit {
  const closed = species.closed_season;
  if (!closed) return { level: "none", text: "법정 금어기가 없는 어종이에요", note: null };

  const warnings = dateKeys.map((d) => ({ d, w: getCatchSeasonWarning(species, dateKeyToNoon(d)) }));
  const red = warnings.filter((x) => x.w?.level === "red");
  if (red.length > 0) {
    return {
      level: "red",
      text: `${red.map((x) => formatDateKeyShort(x.d)).join(", ")}은 금어기라 포획 금지예요`,
      note: red[0].w?.regionNote ?? null,
    };
  }
  const yellow = warnings.find((x) => x.w?.level === "yellow")?.w;
  if (yellow) return { level: "yellow", text: yellow.message, note: yellow.regionNote };

  const period = getSeasonStatus(closed, toKstMMDD(dateKeyToNoon(dateKeys[0]))).periodText;
  return {
    level: "open",
    text: `요청 기간은 금어기가 아니에요${period ? ` (금어기: ${period})` : ""}`,
    note: closed.region_note,
  };
}

// ── 기록 화면(/log/new) "금어기 상시 안내": 날짜와 상관없이 이 어종에 금어기가 있는지 ──────────

export type ClosedSeasonNotice = { text: string; note: string | null };

/**
 * 어종의 금어기 규칙을 날짜와 상관없이 한 줄로 (회색 안내용)
 *  - 고정 기간       → "ⓘ 금어기(11/01~12/31)가 있는 어종이에요"
 *  - variable=true   → "ⓘ 기본 금어기(05/16~06/30), 지역·고시에 따라 다를 수 있어요"
 *  - 기간 없이 고시만 → "ⓘ 금어기가 해마다 고시로 정해지는 어종이에요"
 *  - 금어기 없음      → "ⓘ 법정 금어기가 없는 어종이에요"
 *  region_note(지역 예외 등)는 note로 따로 (작게 표시)
 */
export function getClosedSeasonNotice(species: Species): ClosedSeasonNotice {
  const closed = species.closed_season;
  if (!closed) return { text: "ⓘ 법정 금어기가 없는 어종이에요", note: null };
  const status = getSeasonStatus(closed, "01-01"); // 기간 문구만 쓰므로 기준 날짜는 상관없음
  const note = closed.region_note;
  if (!status.periodShort) return { text: "ⓘ 금어기가 해마다 고시로 정해지는 어종이에요", note };
  if (closed.variable) {
    return { text: `ⓘ 기본 금어기(${status.periodShort}), 지역·고시에 따라 다를 수 있어요`, note };
  }
  return { text: `ⓘ 금어기(${status.periodShort})가 있는 어종이에요`, note };
}
