// 국립해양조사원 바다낚시지수 API(공공데이터포털) 호출 + 응답 정리. ⚠️ 서버에서만 사용 (서비스키 보호)
//
// API 특징 (2026-11-27 실제 호출로 확인, 응답 예시: docs/fishing-index-sample.json)
//  - 전국 49개 포인트를 "포인트 × 날짜 × 시간대 × 어종" 한 줄씩 돌려줌 (약 1,600줄 → 300줄씩 6페이지)
//  - reqDate를 빼면 오늘부터 예보 전체(약 6일)를 한 번에 줌 → 날짜는 받은 뒤 코드에서 고름
//  - 시간대(predcNoonSeCd): 앞의 이틀은 "오전"/"오후", 그 뒤는 "일"(하루 전체)
//  - 예보 어종: 감성돔·참돔·돌돔·농어·우럭·볼락·벵에돔·열기 (+ "기타어종", "-") → 앱 어종과의 매칭표: lib/api-species-map.ts
//  - 확인 당시 gubun=갯바위와 gubun=선상 응답이 완전히 같았음
//  - 여러 페이지를 동시에 요청하면 시간 초과가 잦음 → 한 페이지씩 차례로, 실패하면 잠시 뒤 재시도
//  - 결과는 1시간 동안 서버에 저장(캐시)해서 재사용

import { cacheLife } from "next/cache";
import type { FishingMethod, GradeLevel } from "@/lib/spots-types";

const API_URL =
  "https://apis.data.go.kr/1192136/fcstFishingv2/GetFcstFishingApiServicev2";
const ROWS_PER_PAGE = 300; // API 최대값
const MAX_PAGES = 40; // 혹시 모를 무한 반복 방지

/** API가 돌려주는 한 줄 (필요한 필드만) */
type RawRow = {
  seafsPstnNm?: string; // 포인트 이름
  lat?: string | number; // 위도
  lot?: string | number; // 경도 (lon이 아니라 lot)
  predcYmd?: string; // 예측 날짜
  predcNoonSeCd?: string; // 오전/오후
  seafsTgfshNm?: string; // 대상 어종
  totalIndex?: string; // 낚시지수 (매우좋음~매우나쁨)
  tdlvHrCn?: string; // 물때
  minWvhgt?: string | number; // 파고 최소/최대 (m)
  maxWvhgt?: string | number;
  minWtem?: string | number; // 수온 최소/최대 (℃)
  maxWtem?: string | number;
};

/** 앱에서 쓰기 좋게 정리한 한 줄 */
export type IndexSlot = {
  method: FishingMethod;
  pointName: string;
  lat: number;
  lng: number;
  date: string; // "YYYY-MM-DD"
  session: string; // "오전" / "오후" / "일"(하루 전체)
  fishName: string; // API의 어종 이름 그대로 (예: "감성돔")
  grade: string;
  gradeLevel: GradeLevel;
  tide: string | null;
  waveHeight: string | null;
  waterTemp: string | null;
};

const GRADE_LEVEL: Record<string, GradeLevel> = {
  매우좋음: 5,
  좋음: 4,
  보통: 3,
  나쁨: 2,
  매우나쁨: 1,
};

export class FishingIndexError extends Error {}

const RETRY_WAITS_MS = [0, 1000, 3000, 6000]; // 첫 시도 + 재시도 3번 (점점 더 기다림)
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 한 페이지 받아오기 (실패하면 잠시 기다렸다가 다시 시도) */
async function fetchPage(method: FishingMethod, pageNo: number) {
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) throw new FishingIndexError("서버에 공공데이터포털 키가 설정되지 않았어요.");

  const params = new URLSearchParams({
    serviceKey: key,
    type: "json",
    gubun: method,
    numOfRows: String(ROWS_PER_PAGE),
    pageNo: String(pageNo),
  });

  let lastError: unknown;
  for (const wait of RETRY_WAITS_MS) {
    await sleep(wait);
    try {
      const res = await fetch(`${API_URL}?${params}`, { signal: AbortSignal.timeout(30_000) });
      const data = await res.json();
      // 정상: { header: { resultCode: "00" }, body: { items: { item: [...] }, totalCount } }
      if (data?.header?.resultCode !== "00") {
        throw new FishingIndexError(
          `바다낚시지수 API 오류: ${data?.header?.resultMsg ?? data?.OpenAPI_ServiceResponse?.cmmMsgHeader?.errMsg ?? res.status}`,
        );
      }
      const rawItems = data.body?.items?.item ?? [];
      const items: RawRow[] = Array.isArray(rawItems) ? rawItems : [rawItems]; // 1건이면 배열이 아닐 수 있음
      return { items, totalCount: Number(data.body?.totalCount ?? items.length) };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof FishingIndexError
    ? lastError
    : new FishingIndexError("바다낚시지수 서버가 응답하지 않아요.");
}

/** "0.5", "1.0", "m" → "0.5~1.0m" (값이 하나면 "0.5m", 없으면 null) */
function formatRange(min: unknown, max: unknown, unit: string): string | null {
  const a = Number(min);
  const b = Number(max);
  const hasA = min !== undefined && min !== "" && Number.isFinite(a);
  const hasB = max !== undefined && max !== "" && Number.isFinite(b);
  if (hasA && hasB) return a === b ? `${a}${unit}` : `${a}~${b}${unit}`;
  if (hasA) return `${a}${unit}`;
  if (hasB) return `${b}${unit}`;
  return null;
}

/** "20261127" 또는 "2026-11-27" → "2026-11-27" */
function normalizeDate(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

function toSlot(row: RawRow, method: FishingMethod): IndexSlot | null {
  const lat = Number(row.lat);
  const lng = Number(row.lot);
  const date = normalizeDate(row.predcYmd);
  const grade = String(row.totalIndex ?? "").replace(/\s/g, "");
  const gradeLevel = GRADE_LEVEL[grade];
  if (!row.seafsPstnNm || !Number.isFinite(lat) || !Number.isFinite(lng) || !date || !gradeLevel) {
    return null; // 필수 정보가 빠진 줄은 버림
  }
  return {
    method,
    pointName: row.seafsPstnNm.trim(),
    lat,
    lng,
    date,
    session: String(row.predcNoonSeCd ?? "").trim(),
    fishName: String(row.seafsTgfshNm ?? "").trim(),
    grade,
    gradeLevel,
    tide: row.tdlvHrCn ? String(row.tdlvHrCn).trim() : null,
    waveHeight: formatRange(row.minWvhgt, row.maxWvhgt, "m"),
    waterTemp: formatRange(row.minWtem, row.maxWtem, "℃"),
  };
}

/**
 * 갯바위 또는 선상의 전국 7일 예보 전체를 받아서 정리.
 * 'use cache' → 같은 method로 1시간 안에 다시 부르면 API를 다시 부르지 않고 저장된 결과를 씀
 * (오류가 나면 저장되지 않고 다음 요청 때 다시 시도)
 */
export async function getFishingIndex(method: FishingMethod): Promise<IndexSlot[]> {
  "use cache";
  cacheLife("hours");

  const slots: IndexSlot[] = [];
  let received = 0;
  // 페이지를 한 번에 여러 개 요청하면 API가 시간 초과를 내서, 일부러 한 페이지씩 차례로 받음
  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
    const { items, totalCount } = await fetchPage(method, pageNo);
    received += items.length;
    for (const row of items) {
      const slot = toSlot(row, method);
      if (slot) slots.push(slot);
    }
    if (items.length === 0 || received >= totalCount) break;
  }
  return slots;
}

/**
 * 먼바다 예보 지점인지: 이름이 "목포북항서측(53km)"처럼 기준 항구에서 10km 이상 떨어진 바다 위 좌표
 * → 갯바위·방파제(연안) 요청에는 쓰지 않음 (배를 타야만 가는 곳이라 연안 포인트가 아님)
 * 49개 지점 중 10곳 (2026-11-29 확인: 목포북항서측(53km), 서망항남측(27km), 안흥항 27·30·40km,
 *  인천항서측(24km), 임원항동북동(10km), 척포항 24·25km, 하리항남서(14km))
 */
const OFFSHORE_MIN_KM = 10;
export function isOffshorePoint(pointName: string): boolean {
  const m = pointName.match(/\((\d+)km\)\s*$/);
  return !!m && Number(m[1]) >= OFFSHORE_MIN_KM;
}

/** 화면 표시용 시간대: "일" → "종일" */
export function formatSession(session: string): string {
  return session === "일" ? "종일" : session;
}
