// 포인트 추천(/spots) 화면과 서버 API가 주고받는 데이터 모양.

import type { ClosedSeasonFit, PeakSeasonFit, SeasonWarning } from "@/lib/season";
import type { MulddaeStyle, TidePhase } from "@/lib/mulddae";
import type { FishingTypePref, TechniquePref } from "@/lib/fishing-style";

/** 바다낚시지수 API의 구분값(gubun) = 추천 카드의 낚시 방식. 방파제 요청은 "갯바위"로 조회 */
export type FishingMethod = "갯바위" | "선상";
export type TimePreference = "any" | "morning" | "afternoon" | "night";
/** nearby: 내 주변 / named_place: 특정 지명 근처(또는 그곳에서 출발) / anywhere: 위치 상관없음 */
export type LocationIntent = "nearby" | "named_place" | "anywhere";

/** "아무 어종이나"일 때의 speciesId */
export const ANY_SPECIES = "any";

/** AI가 사용자 문장에서 뽑아낸 요청 (1단계 결과) */
export type SpotRequest = {
  speciesId: string; // species.json의 id, 또는 ANY_SPECIES("any")
  dates: string[]; // "YYYY-MM-DD" (오늘~6일 뒤 중)
  fishingType: FishingTypePref; // 낚시 방식: 갯바위 / 방파제 / 선상 / 상관없음 (추출 스키마의 fishing_type)
  technique: TechniquePref; // 낚시법: 루어 / 찌 / 원투 / 상관없음 (추출 스키마의 method)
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

/** 물살 세기: 그날 조차(최고 만조 − 최저 간조)가 같은 예보지점의 7일 조차 중 어디쯤인지 (상대 비교) */
export type TideStrength = "강함" | "보통" | "약함";

/** 하루 조석 정보 (국립해양조사원 조석예보 + 음력 물때) */
export type TideDayInfo = {
  stationName: string; // 가장 가까운 조석 예보지점 이름
  stationKm: number; // 포인트·출항지에서 예보지점까지 직선거리
  date: string; // "YYYY-MM-DD"
  highs: { time: string; cm: number }[]; // 만조(고조) 시각 "HH:MM"과 조위(cm)
  lows: { time: string; cm: number }[]; // 간조(저조)
  rangeCm: number; // 그날 조차
  strength: TideStrength;
  smallRange: boolean; // 조차가 원래 작은 바다(동해 등)라 물살 영향이 작음
  mulddae: string; // "7물", "조금", "무시"
  mulddaeStyle: MulddaeStyle; // 서해(7물때식) / 남해(8물때식)
  lunarDate: string; // "10.19"
  phase: TidePhase;
};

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
  tide: string | null; // 물때 (바다낚시지수 API 값 대조기/중조기/소조기 — 화면에는 lib/tide.ts tideLabel로 "사리(대조기)" 등)
  tideDay: TideDayInfo | null; // 그날 만조·간조 시각, 음력 물때, 물살 (조석예보 API)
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

/**
 * 낚시지수가 없는 어종: 추천 장소 1곳 + 추천 날짜 (조석예보 물때 점수)
 *  - 선상: 그 어종을 출조하는 출항지 (data/harbors.json)
 *  - 갯바위·방파제: 바다낚시지수 "갯바위" 예보 지점 위치를 연안 후보로 (그 어종 조과가 확인된 곳은 아님)
 */
export type RecommendedHarbor = {
  rank: number;
  name: string;
  region: string; // "충청남도 보령시" (연안 후보는 빈 글자)
  sea: string; // "서해" (연안 후보는 빈 글자)
  lat: number;
  lng: number;
  distanceKm: number | null; // 기준 위치에서 직선거리
  drive: DriveInfo | null; // 이동 정보 (기준 위치가 없으면 null)
  overLimit: string | null; // 이동 조건을 넘는 곳이면 그 설명
  date: string; // 추천 날짜 "YYYY-MM-DD" (물때 점수가 가장 높은 날)
  tideDay: TideDayInfo | null; // 그날 조석 (불러오지 못하면 null)
  tideScore: number | null; // 물때 점수 50~100 (lib/tide-score.ts)
  tideReason: string; // 점수 이유 (코드가 만든 한 줄)
  reason: string; // 추천 이유 (AI, 실패하면 코드가 만든 기본 문구)
  strategy: string; // 상황별 공략법 (AI, 실패하면 rig.tip + 만조·간조 시각으로 만든 기본 문구)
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
  | {
      // 바다 어종인데 낚시지수가 없음 → 억지로 포인트를 고르지 않고 출항지(선상) 또는 연안 후보(갯바위·방파제)로 안내
      status: "harbors";
      placeKind: "harbor" | "shore"; // harbor: 선상 출항지 / shore: 바다낚시지수 갯바위 지점 위치를 쓴 연안 후보
      speciesName: string;
      seasonText: string; // species.json의 season 문장 그대로
      seasonFit: PeakSeasonFit; // 요청 기간이 제철인지
      closedFit: ClosedSeasonFit; // 요청 기간이 금어기인지
      styleLabel: string; // 채비를 고른 기준 ("선상", "갯바위 루어")
      rig: { method: string; bait: string; rod: string }; // species.json 채비·미끼·낚시대 중 요청 방식에 맞는 것만
      harbors: RecommendedHarbor[];
      notices: string[];
      aiFailed: boolean; // AI 설명 실패 → 기본 문구로 대신 표시
    }
  | { status: "closed"; speciesName: string; warning: SeasonWarning } // 금어기 → 추천 대신 경고
  | { status: "nodata"; message: string }
  | { status: "error"; message: string };
