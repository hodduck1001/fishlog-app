// 추천 포인트 카드 1장 (1~3위만 테두리 상자로).
//  - 늘 보임: 순위·포인트명·낚시지수, 날짜·시간대·방식, 핵심 숫자(물때·조차·만조·걸리는 시간), AI 추천 이유
//  - "자세히 보기" 안: 물때(ⓘ 설명)·파고·수온·출항지, 조석(만조·간조·물살), 이동(차 + 배, 카카오맵 길찾기), AI 공략법

import type { DriveInfo, GradeLevel, RecommendedSpot, TideDayInfo, UserLocation } from "@/lib/spots-types";
import { formatDateKeyShort } from "@/lib/date-utils";
import { mulddaeLabel, tideLabel } from "@/lib/tide";
import { SHIP_KMH, formatDuration, getTravel } from "@/lib/travel";
import TideInfo from "./tide-info";
import TideBox, { formatRange } from "./tide-box";

/** 낚시지수 5단계: 연한 청록(매우나쁨) → 중간 청록(매우좋음). 글자로도 단계를 씀 */
const GRADE_STYLE: Record<GradeLevel, string> = {
  5: "bg-sea-400 text-sea-950", // 매우좋음
  4: "bg-sea-300 text-sea-950", // 좋음
  3: "bg-sea-200 text-sea-900", // 보통
  2: "bg-sea-100 text-sea-900", // 나쁨
  1: "bg-sea-50 text-sea-900 ring-1 ring-sea-200", // 매우나쁨
};

export function GradeBadge({ grade, level }: { grade: string; level: GradeLevel }) {
  return (
    <span className={`shrink-0 rounded-sm px-2 py-0.5 text-xs font-bold ${GRADE_STYLE[level]}`}>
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
  const hasTravel = spot.distanceKm !== null || spot.drive !== null;

  return (
    <article className="flex flex-col gap-3 rounded-md border border-ink-200 bg-surface p-4">
      {/* 이동 조건을 넘는 곳 (대안으로 보여줄 때) */}
      {spot.overLimit && <p className="text-sm font-semibold text-ink-700">⚠️ {spot.overLimit}</p>}

      {/* 제목 줄 */}
      <header className="flex items-start gap-3">
        <RankMark rank={spot.rank} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold">{spot.pointName}</h3>
          <p className="text-sm text-ink-600 tabular-nums">
            {/* 바다낚시지수 "갯바위" 구분은 갯바위·방파제(연안) 모두 해당 */}
            {formatDateKeyShort(spot.date)} {spot.session} · {spot.method === "선상" ? "🚤 선상" : "🪨 갯바위·방파제"}
            {showFish && <> · 대상 {spot.targetFish}</>}
          </p>
        </div>
        <GradeBadge grade={spot.grade} level={spot.gradeLevel} />
      </header>

      {spot.drive?.status === "island" && (
        <p className="text-xs font-semibold text-sea-800">🚢 배로 이동해야 하는 섬 포인트예요</p>
      )}

      <KeyFacts tideDay={spot.tideDay} tide={spot.tide} distanceKm={spot.distanceKm} drive={spot.drive} />

      <Explain title="💡 추천 이유" text={spot.reason} />

      <MoreDetails>
        {/* 데이터 (바다낚시지수 원본 값) */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
          <TideInfo tide={spot.tide} />
          <Item label="파고" value={spot.waveHeight} />
          <Item label="수온" value={spot.waterTemp} />
          {spot.harbor && (
            <div className="col-span-2">
              <dt className="inline font-semibold text-ink-700">⚓ 가까운 출항지 </dt>
              <dd className="inline text-ink-800">
                {spot.harbor.name} (포인트에서 약 <span className="tabular-nums">{spot.harbor.distanceKm}km</span>)
                {!spot.harbor.hasSpecies && (
                  <span className="block text-xs text-ink-500">
                    이 항구의 해당 어종 출조 여부는 선사에 확인해 주세요.
                  </span>
                )}
              </dd>
            </div>
          )}
        </dl>

        {/* 조석: 만조·간조 시각, 음력 물때, 물살 (조석예보 API, 못 불러오면 생략) */}
        {spot.tideDay && <TideBox tideDay={spot.tideDay} />}

        {/* 이동: 직선거리 · 차 이동거리 · 걸리는 시간 (기준 위치가 있을 때만) */}
        {hasTravel && (
          <TravelBox distanceKm={spot.distanceKm} drive={spot.drive} placeName={spot.pointName} origin={origin} />
        )}

        <Explain title="🎣 상황별 공략법" text={spot.strategy} />
      </MoreDetails>
    </article>
  );
}

/** 순위 표시 (포인트·출항지 카드 공용) */
export function RankMark({ rank }: { rank: number }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sea-600 font-bold text-white tabular-nums">
      {rank}
    </span>
  );
}

/** 카드 위쪽 핵심 숫자 4칸: 물때 · 조차(물살) · 만조 · 걸리는 시간 (없는 값은 칸을 뺌) */
export function KeyFacts({
  tideDay,
  tide = null,
  distanceKm,
  drive,
}: {
  tideDay: TideDayInfo | null;
  tide?: string | null; // 바다낚시지수 API 물때 (조석 정보가 없을 때만 씀)
  distanceKm: number | null;
  drive: DriveInfo | null;
}) {
  const travel = getTravel(distanceKm, drive);
  const mulddae = tideDay ? mulddaeLabel(tideDay.mulddae) : tideLabel(tide);
  const facts: { label: string; value: string }[] = [];
  if (mulddae) facts.push({ label: "물때", value: mulddae });
  if (tideDay) {
    facts.push({ label: "조차 · 물살", value: `${formatRange(tideDay.rangeCm)} · ${tideDay.strength}` });
    facts.push({
      label: "만조",
      value: tideDay.highs.length > 0 ? tideDay.highs.map((e) => e.time).join(" · ") : "-",
    });
  }
  if (travel) {
    facts.push({
      label: drive?.status === "island" ? "걸리는 시간(차+배)" : "걸리는 시간",
      value: `${travel.estimated ? "약 " : ""}${formatDuration(travel.minutes)}`,
    });
  }
  if (facts.length === 0) return null;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-ink-200 py-3">
      {facts.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-xs text-ink-500">{f.label}</dt>
          <dd className="font-semibold text-ink-900 tabular-nums">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** AI가 쓴 설명 한 덩어리 (💡 추천 이유 / 🎣 상황별 공략법 — 포인트·출항지 카드 공용) */
export function Explain({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <div className="text-sm leading-relaxed">
      <p className="font-semibold text-ink-800">{title}</p>
      <p className="mt-0.5 text-ink-700">{text}</p>
    </div>
  );
}

/** 접었다 펴는 "자세히 보기" (조석·이동·공략법) */
export function MoreDetails({ children }: { children: React.ReactNode }) {
  return (
    <details className="group border-t border-ink-200 pt-1">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-2 text-sm font-semibold text-sea-700 [&::-webkit-details-marker]:hidden">
        <span>
          자세히 보기 <span className="font-normal text-ink-500">· 조석 · 이동 · 공략법</span>
        </span>
        <span aria-hidden className="transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="flex flex-col gap-4 pt-2 pb-1">{children}</div>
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

/** 이동 정보 (추천 포인트 카드·출항지 카드 공용, "자세히 보기" 안) */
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
    <div className="text-sm">
      <p className="font-semibold text-ink-800">
        🚗 이동
        {origin && <span className="font-normal text-ink-500"> · {originName} 출발</span>}
      </p>
      <dl className="mt-2 grid grid-cols-3 gap-x-3">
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

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={`font-bold tabular-nums ${strong ? "text-sea-700" : "text-ink-800"}`}>{value}</dd>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="inline font-semibold text-ink-700">{label} </dt>
      <dd className="inline text-ink-800">{value ?? "-"}</dd>
    </div>
  );
}
