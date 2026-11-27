// 날짜 관련 도우미 함수 모음.
// 서버가 해외(UTC)에 있어도 결과가 같도록, "한국 시간(Asia/Seoul)" 기준으로 계산합니다.

const TIME_ZONE = "Asia/Seoul";

/** 한국 시간 기준 "2026-11-22" */
export function toKstDateKey(date: Date): string {
  // en-CA 형식은 "YYYY-MM-DD"로 나와서 정렬·비교하기 좋음
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** 한국 시간 기준 "2026-11" */
export function toKstMonthKey(date: Date): string {
  return toKstDateKey(date).slice(0, 7);
}

/** 한국 시간 기준 "11-22" (금어기 비교용) */
export function toKstMMDD(date: Date): string {
  return toKstDateKey(date).slice(5);
}

/** "2026-11" → "2026년 11월" */
export function formatMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return `${y}년 ${m}월`;
}

/** "2026-11" 기준으로 n개월 전/후의 월 키 (n이 음수면 과거) */
export function shiftMonthKey(monthKey: string, n: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** 화면 표시용: "2026년 11월 22일 (일)" */
export function formatKstDate(date: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

/** 화면 표시용: "오후 2:30" */
export function formatKstTime(date: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** 오늘(한국 시간)부터 n일 동안의 날짜 키 목록: ["2026-11-27", "2026-11-28", ...] */
export function getKstDateKeys(days: number, from: Date = new Date()): string[] {
  const todayKey = toKstDateKey(from);
  const noon = new Date(`${todayKey}T12:00:00+09:00`).getTime(); // 한국 시간 정오 기준으로 하루씩 더함
  return Array.from({ length: days }, (_, i) => toKstDateKey(new Date(noon + i * 86_400_000)));
}

/** "2026-11-29" → 그날 한국 시간 정오의 Date (요일 계산·금어기 비교용) */
export function dateKeyToNoon(dateKey: string): Date {
  return new Date(`${dateKey}T12:00:00+09:00`);
}

/** "2026-11-29" → "11/29(일)" */
export function formatDateKeyShort(dateKey: string): string {
  const weekday = new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    weekday: "short",
  }).format(dateKeyToNoon(dateKey));
  const [, m, d] = dateKey.split("-").map(Number);
  return `${m}/${d}(${weekday})`;
}

/** Date → <input type="datetime-local">에 넣는 "2026-11-22T14:30" 형식 (브라우저 시간 기준) */
export function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}
