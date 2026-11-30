// 추천 포인트 카드 1장 (1~3위만 테두리 상자, 1위는 연한 청록 바탕으로 살짝 강조).
//  - 늘 보임: 큰 순위 숫자·포인트명·낚시지수, 날짜·시간대·방식, 핵심 숫자(KeyFacts: 물때·조차·물살·만조·걸리는 시간), AI 추천 이유
//  - "자세히 보기" 안 (위와 겹치지 않는 것만): 파고·수온·가까운 출항지, 간조·바닷물 높이·음력(TideDetails),
//    이동 상세(직선거리·차 이동거리·섬이면 차 + 배, 카카오맵 길찾기), AI 공략법

import type { DriveInfo, GradeLevel, RecommendedSpot, UserLocation } from "@/lib/spots-types";
import { formatDateKeyShort } from "@/lib/date-utils";
import { SHIP_KMH, formatDuration } from "@/lib/travel";
import KeyFacts from "./key-facts";
import TideDetails from "./tide-box";

/** 낚시지수 5단계: 청록 진하기로 구분(연한 → 중간), 글자로도 단계를 씀 */
const GRADE_STYLE: Record<GradeLevel, string> = {
  5: "bg-sea-400 text-sea-950 ring-1 ring-sea-500", // 매우좋음
  4: "bg-sea-300 text-sea-950", // 좋음
  3: "bg-sea-200 text-sea-900", // 보통
  2: "bg-sea-100 text-sea-900", // 나쁨
  1: "bg-surface text-sea-800 ring-1 ring-sea-200", // 매우나쁨
};

export function GradeBadge({ grade, level, size = "md" }: { grade: string; level: GradeLevel; size?: "sm" | "md" }) {
  return (
    <span
      className={`shrink-0 rounded-sm px-2 py-1 font-bold ${size === "md" ? "text-sm" : "text-xs"} ${GRADE_STYLE[level]}`}
    >
      낚시지수 {grade}
    </span>
  );
}

/** 추천 결과 상자 (포인트·출항지 카드 공용). 1위만 연한 청록 바탕 + 진한 테두리 */
export function resultBoxClass(featured: boolean): string {
  return `flex flex-col gap-3 rounded-md border p-4 ${
    featured ? "border-sea-400 bg-sea-50" : "border-ink-200 bg-surface"
  }`;
}

export default function SpotCard({
  spot,
  origin,
  showFish = false,
  featured = false,
}: {
  spot: RecommendedSpot;
  origin: UserLocation | null; // 이동 기준 위치 (카카오맵 길찾기 링크의 출발지)
  showFish?: boolean; // 아무 어종 추천이면 대상 어종 표시
  featured?: boolean; // 1위 카드
}) {
  const hasTravel = spot.distanceKm !== null || spot.drive !== null;

  return (
    <article className={resultBoxClass(featured)}>
      {/* 이동 조건을 넘는 곳 (대안으로 보여줄 때) */}
      {spot.overLimit && <p className="text-sm font-semibold text-ink-700">⚠️ {spot.overLimit}</p>}

      {/* 제목 줄: 큰 순위 숫자 + 포인트명 + 낚시지수 */}
      <header className="flex items-start gap-3">
        <RankMark rank={spot.rank} />
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-bold">{spot.pointName}</h3>
          <p className="mt-1 text-sm text-ink-600 tabular-nums">
            {/* 바다낚시지수 "갯바위" 구분은 갯바위·방파제(연안) 모두 해당 */}
            {formatDateKeyShort(spot.date)} {spot.session} · {spot.method === "선상" ? "🚤 선상" : "🪨 갯바위·방파제"}
            {showFish && <> · 대상 {spot.targetFish}</>}
          </p>
        </div>
        <GradeBadge grade={spot.grade} level={spot.gradeLevel} />
      </header>

      {spot.drive?.status === "island" && (
        <p className="text-sm font-semibold text-sea-800">🚢 배로 이동해야 하는 섬 포인트예요</p>
      )}

      <KeyFacts tideDay={spot.tideDay} tide={spot.tide} distanceKm={spot.distanceKm} drive={spot.drive} />

      <Explain title="💡 추천 이유" text={spot.reason} />

      <MoreDetails>
        {/* 바다낚시지수 원본 값 중 위에 없는 것 */}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-ink-500">파고</dt>
          <dd className="text-ink-800 tabular-nums">{spot.waveHeight ?? "-"}</dd>
          <dt className="text-ink-500">수온</dt>
          <dd className="text-ink-800 tabular-nums">{spot.waterTemp ?? "-"}</dd>
          {spot.harbor && (
            <>
              <dt className="text-ink-500">출항지</dt>
              <dd className="text-ink-800">
                ⚓ {spot.harbor.name} (포인트에서 약 <span className="tabular-nums">{spot.harbor.distanceKm}km</span>)
                {!spot.harbor.hasSpecies && (
                  <span className="block text-xs text-ink-500">
                    이 항구의 해당 어종 출조 여부는 선사에 확인해 주세요.
                  </span>
                )}
              </dd>
            </>
          )}
        </dl>

        {/* 조석 중 위에 없는 것: 간조·바닷물 높이·음력 (조석예보 API, 못 불러오면 생략) */}
        {spot.tideDay && <TideDetails tideDay={spot.tideDay} />}

        {/* 이동 상세 (걸리는 시간은 위에 있음) */}
        {hasTravel && (
          <TravelBox distanceKm={spot.distanceKm} drive={spot.drive} placeName={spot.pointName} origin={origin} />
        )}

        <Explain title="🎣 상황별 공략법" text={spot.strategy} />
      </MoreDetails>
    </article>
  );
}

/** 큰 순위 숫자 (포인트·출항지 카드 공용) */
export function RankMark({ rank }: { rank: number }) {
  return (
    <span
      aria-label={`${rank}위`}
      className="w-7 shrink-0 text-center text-3xl leading-none font-bold text-sea-700 tabular-nums"
    >
      {rank}
    </span>
  );
}

/** AI가 쓴 설명 한 덩어리 (💡 추천 이유 / 🎣 상황별 공략법 — 포인트·출항지 카드 공용) */
export function Explain({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <div className="text-sm leading-relaxed">
      <p className="font-semibold text-ink-800">{title}</p>
      <p className="mt-1 text-ink-700">{text}</p>
    </div>
  );
}

/** 접었다 펴는 "자세히 보기" (위 요약에 없는 조석·이동·공략법) */
export function MoreDetails({ children }: { children: React.ReactNode }) {
  return (
    <details className="group border-t border-ink-200">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-sea-700 [&::-webkit-details-marker]:hidden">
        <span>
          자세히 보기 <span className="font-normal text-ink-500">· 조석 · 이동 · 공략법</span>
        </span>
        <span aria-hidden className="transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="flex flex-col gap-4 pt-1 pb-1">{children}</div>
    </details>
  );
}

type CarDrive = Extract<DriveInfo, { status: "ok" | "island" }>;

/** 차 목적지 설명 (직선거리는 포인트까지, 차는 출항지·항구까지일 수 있어서 구분) */
function destNote(drive: CarDrive): string {
  if (drive.destKind === "harbor") return `출항지 ${drive.destName}까지`;
  if (drive.destKind === "nearby_port") return `포인트 근처 항구(${drive.destName})까지`;
  if (drive.destKind === "ferry_port") return `배 타는 곳(${drive.destName})까지`;
  return "포인트까지";
}

/** 카카오맵 길찾기 링크 (출발지 → 도착지, 자동차) */
function kakaoRouteUrl(origin: UserLocation, drive: CarDrive): string {
  const from = encodeURIComponent(origin.source === "gps" ? "내 위치" : origin.label);
  const to = encodeURIComponent(drive.destName);
  return `https://map.kakao.com/link/from/${from},${origin.lat},${origin.lng}/to/${to},${drive.destLat},${drive.destLng}`;
}

/** 이동 상세 (추천 포인트 카드·출항지 카드 공용, "자세히 보기" 안 — 걸리는 시간은 카드 위 요약에 있음) */
export function TravelBox({
  distanceKm,
  drive,
  placeName,
  origin,
}: {
  distanceKm: number | null; // 기준 위치에서 직선거리
  drive: DriveInfo | null;
  placeName: string; // 목적지 이름 (섬이면 "배: 항구 → 여기")
  origin: UserLocation | null;
}) {
  const car = drive?.status === "ok" || drive?.status === "island" ? drive : null;
  const originName = origin ? (origin.source === "gps" ? "내 위치" : origin.label) : "출발지";

  return (
    <div className="text-sm">
      <p className="font-semibold text-ink-800">
        🚗 이동
        {origin && <span className="font-normal text-ink-500"> · {originName} 출발</span>}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-ink-500">직선거리</dt>
        <dd className="text-ink-800 tabular-nums">{distanceKm !== null ? `${distanceKm}km` : "-"}</dd>
        <dt className="text-ink-500">차 이동거리</dt>
        <dd className="text-ink-800 tabular-nums">{car ? `${car.distanceKm}km` : "-"}</dd>
      </dl>

      {/* 섬: 차 → 배 2단계 */}
      {drive?.status === "island" && (
        <ol className="mt-2 flex flex-col gap-1 text-xs text-ink-700 tabular-nums">
          <li>
            <b>① 차</b> {originName} → {drive.destName}: {formatDuration(drive.durationMin)} ({drive.distanceKm}km)
          </li>
          <li>
            <b>② 배</b> {drive.destName} → {placeName}: 약 {formatDuration(drive.ship.estMinutes)}
            <span className="text-ink-500"> (추정: 해상 직선 {drive.ship.seaKm}km ÷ {SHIP_KMH}km/h)</span>
          </li>
          <li className="font-semibold text-ink-800">
            배편 시간은 선사·여객선 시간표를 꼭 확인하세요. 기다리는 시간은 빠져 있어요.
          </li>
        </ol>
      )}

      {car && (
        <p className="mt-2 text-xs text-ink-500">
          차는 {destNote(car)} · 지금 교통 상황 기준
          {origin && (
            <>
              {" "}
              <a
                href={kakaoRouteUrl(origin, car)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold whitespace-nowrap text-sea-700 underline"
              >
                카카오맵 길찾기 ↗
              </a>
            </>
          )}
        </p>
      )}
      {drive?.status === "no_car_route" && (
        <p className="mt-2 text-xs text-caution-700">
          ⛴️ 바다를 건너야 하는데 차로 갈 수 있는 배 타는 곳을 찾지 못했어요. 비행기·장거리 여객선 편을 확인해 주세요.
        </p>
      )}
      {drive?.status === "origin_no_road" && (
        <p className="mt-2 text-xs text-ink-500">
          출발 위치 주변에 도로가 없어 차 경로를 계산하지 못했어요. 걸리는 시간은 직선거리로 어림한 값이에요.
        </p>
      )}
      {drive?.status === "failed" && (
        <p className="mt-2 text-xs text-ink-500">
          길찾기 서버에서 답을 받지 못했어요. 걸리는 시간은 직선거리로 어림한 값이에요.
        </p>
      )}
    </div>
  );
}
