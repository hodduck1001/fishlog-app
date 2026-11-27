// 국립해양조사원 조석예보(고,저조) API + 가장 가까운 예보지점 + 하루 조석 정보. ⚠️ 서버에서만 사용 (서비스키 보호)
//
// API 특징 (2026-11-27 실제 호출로 확인, 응답 예시: docs/tide-sample.json)
//  - 주소: https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService
//  - obsCode(예보지점 코드) + reqDate(yyyyMMdd) → 그날 고조·저조 3~4건 (하루 단위)
//  - extrSe(극치구분): 1 오전 고조, 2 오전 저조, 3 오후 고조, 4 오후 저조 (공식 활용가이드)
//  - predcDt "2026-11-27 04:22"(한국 시간), predcTdlvVl 조위(cm)
//  - 초당 요청 수 제한이 있음(HTTP 429) → 동시에 3개까지만 + 429면 잠시 뒤 다시 시도
//  - 하루치 결과는 날짜가 지나도 바뀌지 않아서 하루 동안 서버에 저장(캐시)
//
// 예보지점: data/tide-stations.json (공식 활용가이드의 코드 166곳 + API 응답 좌표)
//
// 물살 세기 판정 (예보지점마다 조차 크기가 달라서 "같은 지점 안에서의 상대적 위치"로 판단)
//  - 그날 조차 = 그날 가장 높은 만조 − 가장 낮은 간조
//  - 같은 예보지점의 "오늘부터 7일" 조차 중 최소~최대 사이 어디쯤인지로
//    위쪽 1/3이면 강함, 아래쪽 1/3이면 약함, 그 사이는 보통
//    → 서해 5m와 동해 0.3m를 같은 기준으로 비교하지 않음 (동해도 그 지점에서 센 날은 '강함')
//  - 7일 중 최대 조차가 60cm도 안 되는 바다(동해 등)는 smallRange로 "원래 물살 영향이 작은 바다"라고 함께 표시

import { cacheLife } from "next/cache";
import stationsData from "@/data/tide-stations.json";
import { haversineKm, type LatLng } from "@/lib/geo";
import { getKstDateKeys } from "@/lib/date-utils";
import { getMulddae, mulddaeStyleOf } from "@/lib/mulddae";
import type { TideDayInfo, TideStrength } from "@/lib/spots-types";

const API_URL = "https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService";
const MAX_STATION_KM = 50; // 이보다 먼 예보지점은 쓰지 않음 (조석이 달라짐)
const REF_DAYS = 7; // 물살 판정 기준 기간: 같은 지점의 오늘부터 7일 (예보 기간과 같음)
const SMALL_RANGE_CM = 60;
const MAX_CONCURRENT = 3;
const RETRY_WAITS_MS = [0, 800, 2000, 4000];

type Station = { code: string; name: string; lat: number; lng: number };
const STATIONS = (stationsData as { stations: Station[] }).stations;

/** 가장 가까운 조석 예보지점 (50km 안에 없으면 null) */
export function findNearestTideStation(point: LatLng): (Station & { distanceKm: number }) | null {
  let best: (Station & { distanceKm: number }) | null = null;
  for (const s of STATIONS) {
    const d = haversineKm(point, s);
    if (!best || d < best.distanceKm) best = { ...s, distanceKm: d };
  }
  return best && best.distanceKm <= MAX_STATION_KM ? best : null;
}

// ── API 호출 (동시에 3개까지) ──────────────────────────────────────────

let active = 0;
const waiting: (() => void)[] = [];
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await task();
  } finally {
    active--;
    waiting.shift()?.();
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type TideEvent = { time: string; cm: number; high: boolean };

type RawItem = { predcDt?: string; predcTdlvVl?: number | string; extrSe?: string | number };

/** 예보지점 1곳의 하루 고조·저조. 실패하면 throw (실패는 캐시되지 않음) */
async function fetchTideDay(code: string, dateKey: string): Promise<TideEvent[]> {
  "use cache";
  cacheLife("days");

  const key = process.env.DATA_GO_KR_KEY;
  if (!key) throw new Error("DATA_GO_KR_KEY가 설정되지 않았어요.");
  const params = new URLSearchParams({
    serviceKey: key,
    obsCode: code,
    reqDate: dateKey.replace(/-/g, ""),
    type: "json",
    numOfRows: "10",
  });

  return limited(async () => {
    let lastError: unknown;
    for (const wait of RETRY_WAITS_MS) {
      await sleep(wait);
      try {
        const res = await fetch(`${API_URL}?${params}`, { signal: AbortSignal.timeout(10_000) });
        if (res.status === 429) throw new Error("초당 요청 제한(429)");
        const data = await res.json();
        if (data?.header?.resultCode !== "00") throw new Error(`조석예보 API 오류: ${data?.header?.resultMsg ?? res.status}`);
        const raw = data.body?.items?.item ?? [];
        const items: RawItem[] = Array.isArray(raw) ? raw : [raw];
        return items
          .map((it) => ({
            time: String(it.predcDt ?? "").slice(11, 16), // "2026-11-27 04:22" → "04:22"
            cm: Math.round(Number(it.predcTdlvVl)),
            high: String(it.extrSe) === "1" || String(it.extrSe) === "3", // 1·3 고조, 2·4 저조
          }))
          .filter((e) => /^\d{2}:\d{2}$/.test(e.time) && Number.isFinite(e.cm))
          .sort((a, b) => a.time.localeCompare(b.time));
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  });
}

/** 하루 조차 (고조·저조가 둘 다 있어야 계산) */
function rangeOf(events: TideEvent[]): number | null {
  const highs = events.filter((e) => e.high).map((e) => e.cm);
  const lows = events.filter((e) => !e.high).map((e) => e.cm);
  return highs.length && lows.length ? Math.max(...highs) - Math.min(...lows) : null;
}

function classify(range: number, min: number, max: number): TideStrength {
  if (max - min < 1) return "보통";
  const r = (range - min) / (max - min);
  return r >= 2 / 3 ? "강함" : r <= 1 / 3 ? "약함" : "보통";
}

/**
 * 한 장소(포인트·출항지)의 날짜별 조석 정보.
 * 가장 가까운 예보지점의 7일치를 받아 물살 기준을 정하고, 요청 날짜마다 만조·간조·물때·물살을 돌려줌.
 * 실패한 날짜는 빠짐 (예보지점이 없거나 전부 실패하면 빈 Map) — 조석은 참고 정보라 추천 전체를 막지 않음
 */
export async function getTideDays(point: LatLng, dates: string[]): Promise<Map<string, TideDayInfo>> {
  const result = new Map<string, TideDayInfo>();
  const station = findNearestTideStation(point);
  if (!station) return result;

  const refDates = [...new Set([...getKstDateKeys(REF_DAYS), ...dates])];
  const days = await Promise.all(
    refDates.map((d) =>
      fetchTideDay(station.code, d)
        .then((events) => [d, events] as const)
        .catch((error) => {
          console.error(`[tide] ${station.name}(${station.code}) ${d} 조석 실패:`, error);
          return [d, null] as const;
        }),
    ),
  );
  const byDate = new Map(days);
  const ranges = days.map(([, ev]) => (ev ? rangeOf(ev) : null)).filter((r): r is number => r !== null);
  if (ranges.length === 0) return result;
  const min = Math.min(...ranges);
  const max = Math.max(...ranges);
  const smallRange = max < SMALL_RANGE_CM;
  const style = mulddaeStyleOf(station);

  for (const date of dates) {
    const events = byDate.get(date);
    const range = events ? rangeOf(events) : null;
    if (!events || range === null) continue;
    const m = getMulddae(date, style);
    result.set(date, {
      stationName: station.name,
      stationKm: Math.round(station.distanceKm * 10) / 10,
      date,
      highs: events.filter((e) => e.high).map(({ time, cm }) => ({ time, cm })),
      lows: events.filter((e) => !e.high).map(({ time, cm }) => ({ time, cm })),
      rangeCm: range,
      strength: classify(range, min, max),
      smallRange,
      mulddae: m.name,
      mulddaeStyle: m.style,
      lunarDate: m.lunarDate,
      phase: m.phase,
    });
  }
  return result;
}
