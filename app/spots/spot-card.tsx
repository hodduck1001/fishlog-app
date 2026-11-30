// 추천 포인트 카드 1장: 포인트명, 날짜·시간대, 낚시지수(5단계 색상), 파고·수온, 조석(만조·간조·물살·물때 한 줄 "12물 · 중간 물때"),
// 이동(직선거리·차 이동거리·걸리는 시간, 섬이면 차 + 배 2단계 + 카카오맵 길찾기 링크), 출항지, AI 공략법
// 같은 정보는 카드 안에서 한 번만: 물때는 조석 상자에만 (조석을 못 불러온 경우에만 위쪽 데이터 칸에 바다낚시지수 물때를 대신 표시)

import type { DriveInfo, GradeLevel, RecommendedSpot, UserLocation } from "@/lib/spots-types";
import { formatDateKeyShort } from "@/lib/date-utils";
import { SHIP_KMH, formatDuration, getTravel } from "@/lib/travel";
import TideInfo from "./tide-info";
import TideBox from "./tide-box";

/** 낚시지수 5단계 색상 */
const GRADE_STYLE: Record<GradeLevel, string> = {
  5: "bg-blue-600 text-white", // 매우좋음
  4: "bg-emerald-500 text-white", // 좋음
  3: "bg-yellow-400 text-yellow-950", // 보통
  2: "bg-orange-500 text-white", // 나쁨
  1: "bg-red-600 text-white", // 매우나쁨
};

export function GradeBadge({ grade, level }: { grade: string; level: GradeLevel }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${GRADE_STYLE[level]}`}>
      낚시지수 {grade}
    </span>
  );
}

export default function SpotCard({
  spot,
  origin,
  showFish = false,
}: {
  spot: RecommendedSpot;
  origin: UserLocation | null; // 이동 기준 위치 (카카오맵 길찾기 링크의 출발지)
  showFish?: boolean; // 아무 어종 추천이면 대상 어종 표시
}) {
  return (
    <article className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm">
      {/* 이동 조건을 넘는 곳 (대안으로 보여줄 때) */}
      {spot.overLimit && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-sm font-semibold text-rose-800">
          ⚠️ {spot.overLimit}
        </p>
      )}

      {/* 제목 줄 */}
      <header className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-600 font-bold text-white">
          {spot.rank}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold">{spot.pointName}</h3>
          <p className="text-sm text-slate-600">
            {/* 바다낚시지수 "갯바위" 구분은 갯바위·방파제(연안) 모두 해당 */}
            {formatDateKeyShort(spot.date)} {spot.session} · {spot.method === "선상" ? "🚤 선상" : "🪨 갯바위·방파제"}
            {showFish && <> · 🎯 {spot.targetFish}</>}
          </p>
        </div>
        <GradeBadge grade={spot.grade} level={spot.gradeLevel} />
      </header>

      {/* 섬 포인트 배지 */}
      {spot.drive?.status === "island" && (
        <p className="self-start rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">
          🚢 배로 이동해야 하는 섬 포인트예요
        </p>
      )}

      {/* 데이터 (바다낚시지수 원본 값) — 물때는 아래 조석 상자에 합쳐서 보여 주므로 여기서는 뺌 */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-sky-50 p-3 text-sm">
        {!spot.tideDay && <TideInfo tide={spot.tide} />}
        <Item label="〰️ 파고" value={spot.waveHeight} />
        <Item label="🌡️ 수온" value={spot.waterTemp} />
        {spot.harbor && (
          <div className="col-span-2">
            <dt className="inline font-semibold text-slate-700">⚓ 가까운 출항지 </dt>
            <dd className="inline text-slate-800">
              {spot.harbor.name} (포인트에서 약 {spot.harbor.distanceKm}km)
              {!spot.harbor.hasSpecies && (
                <span className="block text-xs text-slate-500">
                  이 항구의 해당 어종 출조 여부는 선사에 확인해 주세요.
                </span>
              )}
            </dd>
          </div>
        )}
      </dl>

      {/* 조석: 만조·간조 시각, 물때 한 줄, 물살 (조석예보 API, 못 불러오면 생략) */}
      {spot.tideDay && <TideBox tideDay={spot.tideDay} tide={spot.tide} />}

      {/* 이동: 직선거리 · 차 이동거리 · 걸리는 시간 (기준 위치가 있을 때만) */}
      {(spot.distanceKm !== null || spot.drive) && (
        <TravelBox distanceKm={spot.distanceKm} drive={spot.drive} placeName={spot.pointName} origin={origin} />
      )}

      {/* AI 설명 */}
      <ExplainSections reason={spot.reason} strategy={spot.strategy} />
    </article>
  );
}

/** 💡 추천 이유 / 🎣 상황별 공략법 (포인트 카드·출항지 카드 공용) */
export function ExplainSections({ reason, strategy }: { reason: string; strategy: string }) {
  return (
    <>
      {reason && (
        <div className="text-sm leading-relaxed">
          <p className="font-semibold text-slate-800">💡 추천 이유</p>
          <p className="mt-0.5 text-slate-700">{reason}</p>
        </div>
      )}
      {strategy && (
        <div className="text-sm leading-relaxed">
          <p className="font-semibold text-slate-800">🎣 상황별 공략법</p>
          <p className="mt-0.5 text-slate-700">{strategy}</p>
        </div>
      )}
    </>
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

/** 이동 상자 (추천 포인트 카드·출항지 카드 공용) */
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
  const travel = getTravel(distanceKm, drive);
  const originName = origin ? (origin.source === "gps" ? "내 위치" : origin.label) : "출발지";

  return (
    <div className="rounded-lg border border-slate-200 p-3 text-sm">
      <p className="font-semibold text-slate-800">
        🚗 이동
        {origin && <span className="font-normal text-slate-500"> · {originName} 출발</span>}
      </p>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        <Stat label="직선거리" value={distanceKm !== null ? `${distanceKm}km` : "-"} />
        <Stat label="차 이동거리" value={car ? `${car.distanceKm}km` : "-"} />
        <Stat
          label={drive?.status === "island" ? "걸리는 시간(차+배)" : "걸리는 시간"}
          value={travel ? `${travel.estimated ? "약 " : ""}${formatDuration(travel.minutes)}` : "-"}
          strong
        />
      </dl>

      {/* 섬: 차 → 배 2단계 */}
      {drive?.status === "island" && (
        <ol className="mt-2 flex flex-col gap-1 rounded-md bg-indigo-50 p-2.5 text-xs text-indigo-950">
          <li>
            <b>① 차</b> {originName} → {drive.destName}: {formatDuration(drive.durationMin)} ({drive.distanceKm}km)
          </li>
          <li>
            <b>② 배</b> {drive.destName} → {placeName}: 약 {formatDuration(drive.ship.estMinutes)}
            <span className="text-indigo-700"> (추정: 해상 직선 {drive.ship.seaKm}km ÷ {SHIP_KMH}km/h)</span>
          </li>
          <li className="font-semibold">배편 시간은 선사·여객선 시간표를 꼭 확인하세요. 기다리는 시간은 빠져 있어요.</li>
        </ol>
      )}

      {car && (
        <p className="mt-2 text-xs text-slate-500">
          차는 {destNote(car)} · 지금 교통 상황 기준
          {origin && (
            <>
              {" "}
              <a
                href={kakaoRouteUrl(origin, car)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold whitespace-nowrap text-sky-700 underline"
              >
                카카오맵 길찾기 ↗
              </a>
            </>
          )}
        </p>
      )}
      {drive?.status === "no_car_route" && (
        <p className="mt-2 text-xs text-amber-700">
          ⛴️ 바다를 건너야 하는데 차로 갈 수 있는 배 타는 곳을 찾지 못했어요. 비행기·장거리 여객선 편을 확인해 주세요.
        </p>
      )}
      {drive?.status === "origin_no_road" && (
        <p className="mt-2 text-xs text-slate-500">
          출발 위치 주변에 도로가 없어 차 경로를 계산하지 못했어요. 걸리는 시간은 직선거리로 어림한 값이에요.
        </p>
      )}
      {drive?.status === "failed" && (
        <p className="mt-2 text-xs text-slate-500">
          길찾기 서버에서 답을 받지 못했어요. 걸리는 시간은 직선거리로 어림한 값이에요.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-md bg-slate-50 px-1 py-1.5">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`font-bold ${strong ? "text-sky-700" : "text-slate-800"}`}>{value}</dd>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="inline font-semibold text-slate-700">{label} </dt>
      <dd className="inline text-slate-800">{value ?? "-"}</dd>
    </div>
  );
}
