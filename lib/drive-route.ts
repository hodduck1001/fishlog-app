// 이동 정보 계산 (카카오모빌리티 "자동차 길찾기" + 섬이면 배 타는 항구 찾기). ⚠️ 서버에서만 사용 (REST API 키 보호)
//
// 2026-11-27 실제 호출로 확인한 내용
//  - 지역 검색(/api/geocode)과 같은 카카오 REST API 키로 바로 동작 (헤더 Authorization: KakaoAK {키})
//  - 그냥 요청하면 카페리 구간도 경로에 넣음 (서울→서귀포가 "완도→제주 배"를 포함한 경로로 나옴)
//    → avoid=ferries로 배 구간을 빼고 "차로만 가는 길"을 구함
//  - 바다낚시지수 지점의 절반가량은 바다 위 좌표 → data/point-access.json의 근처 항구까지로 계산
//  - 한꺼번에 너무 많이 요청하면 연결 시간 초과가 나서 동시에 4개까지만 요청
//  - 걸리는 시간은 "지금 출발했을 때"의 실시간 교통 기준
//
// 길찾기 결과 코드 → 이 앱의 처리 (2026-11-27 버그 수정: 예전엔 102도 '서버 오류'로 처리했음)
//    0          : 성공
//    1, 103     : 경로 없음(섬·바다 위) → 배 타는 항구를 찾아 "차 + 배" 2단계로 안내
//    102        : 출발지 주변에 도로 없음 (산속·바다 위 출발 좌표) → 출발지 문제로 따로 안내
//    그 밖·HTTP 오류·시간 초과 : 서버 오류

import { cacheLife } from "next/cache";
import accessData from "@/data/point-access.json";
import { HARBORS } from "@/lib/harbors";
import { haversineKm, type LatLng } from "@/lib/geo";
import { SHIP_KMH } from "@/lib/travel";
import type { DriveDestKind, DriveInfo, FishingMethod } from "@/lib/spots-types";

const DIRECTIONS_URL = "https://apis-navi.kakaomobility.com/v1/directions";
const KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json";
const MAX_CONCURRENT = 4; // 동시에 보내는 길찾기 요청 수
const MAX_FERRY_PORTS = 8; // 섬 하나당 시험해 볼 항구 수 (같은 항구는 요청 안에서 한 번만 길찾기)
const MAX_FERRY_KM = 160; // 이보다 먼 항구는 배 타는 곳으로 보지 않음

type Place = { name: string; lat: number; lng: number };

/** 바다 위 예보 지점 → 차로 갈 수 있는 근처 항구 */
const POINT_ACCESS = (accessData as { access: Record<string, Place> }).access;

export type DriveTarget = Place & { kind: DriveDestKind };

/**
 * 차 목적지 정하기
 *  - 선상: 배를 타는 출항지
 *  - 바다 위 지점: 대응표(point-access.json)의 근처 항구
 *  - 그 밖: 포인트 좌표 그대로 (섬이면 길찾기에서 '경로 없음' → 배 타는 항구를 따로 찾음)
 */
export function getDriveTarget(
  spot: { pointName: string; lat: number; lng: number; method: FishingMethod },
  harbor: Place | null,
): DriveTarget {
  if (spot.method === "선상" && harbor) {
    return { name: harbor.name, lat: harbor.lat, lng: harbor.lng, kind: "harbor" };
  }
  const port = POINT_ACCESS[spot.pointName];
  if (port) return { ...port, kind: "nearby_port" };
  return { name: spot.pointName, lat: spot.lat, lng: spot.lng, kind: "point" };
}

// ── 길찾기 1번 ────────────────────────────────────────────────────────

type RouteOk = { distanceKm: number; durationMin: number };
type RouteResult = RouteOk | "no_route" | "origin_no_road" | "error";

type KakaoDirections = {
  routes?: {
    result_code: number;
    result_msg: string;
    summary?: { distance: number; duration: number }; // m, 초
  }[];
};

async function requestRoute(origin: LatLng, dest: LatLng, apiKey: string): Promise<RouteResult> {
  const params = new URLSearchParams({
    origin: `${origin.lng},${origin.lat}`, // 카카오는 "경도,위도" 순서
    destination: `${dest.lng},${dest.lat}`,
    priority: "RECOMMEND", // 카카오내비 추천 경로
    avoid: "ferries", // 배(카페리) 구간 빼기
    summary: "true", // 상세 경로 없이 거리·시간만
  });
  try {
    const res = await fetch(`${DIRECTIONS_URL}?${params}`, {
      headers: { Authorization: `KakaoAK ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[drive-route] 길찾기 HTTP 오류:", res.status, (await res.text()).slice(0, 200));
      return "error";
    }
    const route = ((await res.json()) as KakaoDirections).routes?.[0];
    switch (route?.result_code) {
      case 0: {
        const meters = route.summary?.distance ?? 0;
        return {
          // 10km 미만은 소수 첫째 자리까지 (예: 4.6km)
          distanceKm: meters < 10_000 ? Math.round(meters / 100) / 10 : Math.round(meters / 1000),
          durationMin: Math.max(1, Math.round((route.summary?.duration ?? 0) / 60)),
        };
      }
      case 104: // 출발지와 도착지가 5m 이내
        return { distanceKm: 0, durationMin: 0 };
      case 1: // 길찾기 결과 없음 (배 없이는 못 가는 섬 등)
      case 103: // 도착지 주변에 도로 없음 (바다 위, 섬)
        return "no_route";
      case 102: // 출발지 주변에 도로 없음
        return "origin_no_road";
      default:
        console.error("[drive-route] 길찾기 실패:", route?.result_code, route?.result_msg);
        return "error";
    }
  } catch (error) {
    console.error("[drive-route] 길찾기 연결 실패:", error); // 시간 초과 포함
    return "error";
  }
}

// ── 요청 1번 동안 쓰는 길찾기 세션 (같은 목적지는 한 번만, 동시에 4개까지) ──────────

export type DriveSession = {
  route: (dest: Place) => Promise<RouteResult>;
};

export function createDriveSession(origin: LatLng): DriveSession | null {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    console.error("[drive-route] KAKAO_REST_API_KEY가 설정되지 않았어요.");
    return null;
  }

  const cache = new Map<string, Promise<RouteResult>>();
  // 동시 요청 수 제한: 빈자리가 없으면 줄을 서서 기다림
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

  return {
    route(dest) {
      const key = `${dest.lat},${dest.lng}`;
      if (!cache.has(key)) cache.set(key, limited(() => requestRoute(origin, dest, apiKey)));
      return cache.get(key)!;
    },
  };
}

// ── 섬 포인트: 배 타는 항구 후보 ─────────────────────────────────────────

/**
 * 섬(또는 바다 건너) 포인트 근처의 배 타는 곳 후보 — 가까운 순, 같은 읍·면은 하나만.
 * 카카오 키워드 검색 "여객선터미널" + 출항지 목록(harbors.json).
 * 위치만으로 정해지는 값이라 하루 동안 서버에 저장(캐시).
 */
async function findFerryPortCandidates(lat: number, lng: number): Promise<Place[]> {
  "use cache";
  cacheLife("days");

  const apiKey = process.env.KAKAO_REST_API_KEY ?? "";
  const params = new URLSearchParams({
    query: "여객선터미널",
    x: String(lng),
    y: String(lat),
    sort: "distance",
    size: "15",
  });
  const res = await fetch(`${KEYWORD_URL}?${params}`, {
    headers: { Authorization: `KakaoAK ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`여객선터미널 검색 실패 HTTP ${res.status}`); // 실패는 캐시하지 않음
  const docs = ((await res.json()) as {
    documents?: { place_name: string; address_name: string; x: string; y: string }[];
  }).documents ?? [];

  const point = { lat, lng };
  const candidates = [
    ...docs.map((d) => ({
      name: d.place_name,
      lat: Number(d.y),
      lng: Number(d.x),
      area: d.address_name.split(" ").slice(0, 3).join(" "), // 같은 읍·면(같은 섬)은 하나만 시험
    })),
    ...HARBORS.map((h) => ({ name: h.name, lat: h.lat, lng: h.lng, area: `harbor:${h.id}` })),
  ]
    .map((p) => ({ ...p, km: haversineKm(point, p) }))
    .filter((p) => p.km <= MAX_FERRY_KM)
    .sort((a, b) => a.km - b.km);

  const picked: typeof candidates = [];
  for (const p of candidates) {
    if (picked.some((q) => q.area === p.area || haversineKm(q, p) < 2)) continue;
    picked.push(p);
    if (picked.length === MAX_FERRY_PORTS) break;
  }
  return picked.map(({ name, lat, lng }) => ({ name, lat, lng }));
}

// ── 목적지 1곳까지의 이동 정보 ────────────────────────────────────────

async function getDriveInfo(session: DriveSession, target: DriveTarget): Promise<DriveInfo> {
  const r = await session.route(target);
  if (r === "error") return { status: "failed" };
  if (r === "origin_no_road") return { status: "origin_no_road" };
  if (r !== "no_route") {
    return {
      status: "ok",
      destName: target.name,
      destKind: target.kind,
      destLat: target.lat,
      destLng: target.lng,
      ...r,
    };
  }

  // 차로 못 감 → 섬(바다 건너)으로 보고 배 타는 항구 찾기:
  // 포인트 근처 항구들 중 출발지에서 차로 갈 수 있는 곳만 남기고 (섬 안의 터미널은 차로 못 가서 자동으로 빠짐),
  // 그중 "차 시간 + 배 시간(추정)"이 가장 짧은 항구를 고름
  let ports: Place[];
  try {
    ports = await findFerryPortCandidates(target.lat, target.lng);
  } catch (error) {
    console.error("[drive-route] 항구 검색 실패:", error);
    return { status: "no_car_route", destName: target.name };
  }
  const results = await Promise.all(ports.map((p) => session.route(p)));
  const options = ports.flatMap((port, i) => {
    const car = results[i];
    if (typeof car !== "object") return [];
    const seaKm = Math.round(haversineKm(port, target) * 10) / 10;
    // 배 시간은 추정: 직선 해상거리 ÷ 25km/h (최소 5분). 실제는 선사·여객선 시간표 확인
    const estMinutes = Math.max(5, Math.round((seaKm / SHIP_KMH) * 60));
    return [{ port, car, ship: { seaKm, estMinutes }, total: car.durationMin + estMinutes }];
  });
  if (options.length === 0) return { status: "no_car_route", destName: target.name };

  const best = options.reduce((a, b) => (b.total < a.total ? b : a));
  return {
    status: "island",
    destName: best.port.name,
    destKind: "ferry_port",
    destLat: best.port.lat,
    destLng: best.port.lng,
    ...best.car,
    ship: best.ship,
  };
}

/** 여러 목적지의 이동 정보 (세션이 없으면 모두 failed) */
export async function getDriveInfos(
  session: DriveSession | null,
  targets: DriveTarget[],
): Promise<DriveInfo[]> {
  if (!session) return targets.map(() => ({ status: "failed" }));
  return Promise.all(targets.map((t) => getDriveInfo(session, t)));
}
