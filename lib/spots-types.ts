// 포인트 추천(/spots) 화면과 서버 API가 주고받는 데이터 모양.

import type { SeasonWarning } from "@/lib/season";

export type FishingMethod = "갯바위" | "선상";
export type MethodPreference = FishingMethod | "상관없음";
export type TimePreference = "any" | "morning" | "afternoon" | "night";
/** nearby: 내 주변 / named_place: 특정 지명 근처(또는 그곳에서 출발) / anywhere: 위치 상관없음 */
export type LocationIntent = "nearby" | "named_place" | "anywhere";

/** "아무 어종이나"일 때의 speciesId */
export const ANY_SPECIES = "any";

/** AI가 사용자 문장에서 뽑아낸 요청 (1단계 결과) */
export type SpotRequest = {
  speciesId: string; // species.json의 id, 또는 ANY_SPECIES("any")
  dates: string[]; // "YYYY-MM-DD" (오늘~6일 뒤 중)
  method: MethodPreference;
  timeOfDay: TimePreference;
  locationIntent: LocationIntent;
  placeName: string; // named_place일 때 지명 (예: "태안")
  maxTravelMinutes: number | null; // 이동 시간 조건 ("한 시간 이내" → 60), 없으면 null
  maxDistanceKm: number | null; // 이동 거리 조건 ("30km 이내" → 30), 없으면 null
  summary: string; // 화면 표시용 한 줄 요약 (코드가 만듦)
};

/** 채팅 한 줄 */
export type ChatTurn = { role: "user" | "assistant"; text: string };

/** POST /api/spots/parse 응답 */
export type ParseResponse =
  | { type: "request"; request: SpotRequest }
  | { type: "clarify"; message: string } // 모호해서 되묻는 메시지
  | { type: "error"; message: string };

export type UserLocation = {
  lat: number;
  lng: number;
  label: string; // "내 위치" 또는 검색한 장소 이름
  source: "gps" | "search";
};

export type GradeLevel = 1 | 2 | 3 | 4 | 5;

/**
 * 차 목적지 종류
 * - point: 포인트 자체 (육지 포인트)
 * - harbor: 선상낚시 출항지
 * - nearby_port: 포인트가 바다 위라서 대신 정한 근처 항구 (data/point-access.json)
 * - ferry_port: 섬 포인트라서 배를 타는 항구
 */
export type DriveDestKind = "point" | "harbor" | "nearby_port" | "ferry_port";

/** 차로 가는 구간 */
type CarLeg = {
  destName: string; // 차 목적지 이름
  destKind: DriveDestKind;
  destLat: number;
  destLng: number;
  distanceKm: number; // 차 이동거리
  durationMin: number; // 걸리는 시간 (지금 교통 상황 기준)
};

/**
 * 기준 위치 → 포인트까지 이동 정보 (카카오 길찾기)
 * - ok: 차로 바로 감
 * - island: 섬 포인트 → 차로 항구까지 + 배 (배 시간은 직선 해상거리 ÷ 25km/h 추정)
 * - no_car_route: 차와 배로 이어지는 길을 못 찾음 (바다 건너 등)
 * - origin_no_road: 출발 위치 주변에 도로가 없음 (산속·바다 위 좌표)
 * - failed: 길찾기 서버 오류·시간 초과
 */
export type DriveInfo =
  | ({ status: "ok" } & CarLeg)
  | ({ status: "island" } & CarLeg & { ship: { seaKm: number; estMinutes: number } })
  | { status: "no_car_route"; destName: string }
  | { status: "origin_no_road" }
  | { status: "failed" };

/** 추천 포인트 1곳 (카드 1장) */
export type RecommendedSpot = {
  rank: number;
  pointName: string;
  lat: number;
  lng: number;
  method: FishingMethod;
  date: string; // "YYYY-MM-DD"
  session: string; // "오전" / "오후" / "종일"
  targetFish: string; // 대상 어종 (아무 어종 추천일 때 포인트마다 다름)
  grade: string; // "매우좋음" ~ "매우나쁨"
  gradeLevel: GradeLevel;
  gradeBasis: string | null; // 개별 예보가 없어 다른 지수를 썼으면 그 이름 (예: "기타어종")
  tide: string | null; // 물때
  waveHeight: string | null; // "0.5~1.0m"
  waterTemp: string | null; // "15.2~16.0℃"
  distanceKm: number | null; // 기준 위치에서 직선거리
  drive: DriveInfo | null; // 이동 정보 (기준 위치가 없으면 null)
  overLimit: string | null; // 이동 조건을 넘는 곳이면 그 설명 (대안으로 보여줄 때)
  harbor: {
    name: string;
    region: string;
    lat: number;
    lng: number;
    distanceKm: number;
    hasSpecies: boolean;
  } | null;
  reason: string; // AI 추천 이유
  strategy: string; // AI 상황별 공략법
};

/** 조건 안에서 지수가 좋은 다른 어종 (대안 B 목록 한 줄) */
export type AltFish = {
  fishName: string;
  pointName: string;
  grade: string;
  gradeLevel: GradeLevel;
  date: string;
  session: string;
  travelMinutes: number | null;
  travelEstimated: boolean;
};

/** POST /api/spots/recommend 응답 */
export type RecommendResponse =
  | {
      status: "ok";
      speciesName: string;
      anySpecies: boolean; // 아무 어종 추천이면 카드에 어종을 표시
      spots: RecommendedSpot[];
      notices: string[]; // 금어기로 뺀 날짜 등 참고 안내
      seasonNotice: SeasonWarning | null; // 노란 금어기 안내 (고시에 따라 다름)
      aiFailed: boolean; // AI 공략법 생성 실패 여부 (데이터는 그대로 보여줌)
    }
  | {
      // 이동 조건 안에 맞는 포인트가 없음 → 억지로 추천하지 않고 대안 제시
      status: "none_within";
      speciesName: string;
      message: string; // "강릉에서 1시간 안에 갈 수 있는 참돔 포인트가 없어요"
      limitText: string; // "이동 1시간 이내"
      nearest: RecommendedSpot | null; // 대안 A: 조건은 넘지만 가장 가까운 포인트
      otherFish: AltFish[]; // 대안 B: 조건 안에서 지수가 좋은 다른 어종
      retryLimits: { maxTravelMinutes: number | null; maxDistanceKm: number | null } | null; // "조건 늘려서 다시 찾기" 값
      notices: string[];
      aiFailed: boolean;
    }
  | { status: "closed"; speciesName: string; warning: SeasonWarning } // 금어기 → 추천 대신 경고
  | { status: "nodata"; message: string }
  | { status: "error"; message: string };
