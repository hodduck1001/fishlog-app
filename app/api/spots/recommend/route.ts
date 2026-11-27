// POST /api/spots/recommend   body: { request: SpotRequest, location: UserLocation | null }
// 2~5단계: "사실은 데이터에서, 설명은 AI가"
//   ① 금어기 검사 (lib/season.ts 공용 함수) → 요청 기간이 전부 금어기면 추천 대신 빨간 경고
//   ② 바다낚시지수 API(공공데이터) → 찾는 어종·날짜의 줄만 → 1차 순위(지수 + 직선거리)로 후보 8곳
//      (아무 어종이면 앱이 아는 어종 전부, 개별 예보가 없는 어종은 출조 항구 근처 '기타어종' 지수로 대신)
//   ③ 선상이면 가까운 출항지(data/harbors.json) 매칭
//   ④ 카카오 길찾기로 후보마다 이동 정보 (섬이면 차로 항구까지 + 배 추정)
//      → 이동 조건(예: 1시간 이내)에 맞는 곳만 → 2차 순위(지수 + 이동 시간)로 최종 3곳 (코드가 결정)
//      → 조건에 맞는 곳이 없으면 억지로 추천하지 않고 "없음" + 대안 A(가장 가까운 곳) + 대안 B(다른 어종)
//   ⑤ Claude에게 정해진 포인트 데이터 + species.json 채비 정보만 주고 "추천 이유 + 공략법" 작성
//      (AI는 순위를 바꾸거나 다른 장소를 추가할 수 없음 — 이미 정해진 곳에 대한 설명만 씀)

import Anthropic from "@anthropic-ai/sdk";
import { SPECIES, getSpeciesById, type Species } from "@/lib/species";
import { getCatchSeasonWarning, type SeasonWarning } from "@/lib/season";
import {
  getFishingIndex,
  FishingIndexError,
  formatSession,
  listForecastFish,
  type IndexSlot,
} from "@/lib/fishing-index";
import {
  isSameSpecies,
  rankSpots,
  rerankByDrive,
  type FishMatcher,
  type RankedSpot,
} from "@/lib/spot-ranking";
import { HARBORS, findNearestHarbor, type NearbyHarbor } from "@/lib/harbors";
import {
  createDriveSession,
  getDriveInfos,
  getDriveTarget,
  type DriveSession,
} from "@/lib/drive-route";
import { haversineKm } from "@/lib/geo";
import { withObject, withTopic } from "@/lib/korean";
import { dateKeyToNoon, formatDateKeyShort, getKstDateKeys } from "@/lib/date-utils";
import {
  formatDuration,
  formatLimit,
  getTravel,
  hasLimits,
  meetsLimits,
  straightKmBound,
  type TravelLimits,
} from "@/lib/travel";
import {
  ANY_SPECIES,
  type AltFish,
  type DriveInfo,
  type FishingMethod,
  type RecommendResponse,
  type RecommendedSpot,
  type SpotRequest,
  type TimePreference,
  type UserLocation,
} from "@/lib/spots-types";

const MODEL = "claude-sonnet-5-5";
const client = new Anthropic();

/** 1차 순위에서 남길 후보 수 (이 후보들만 카카오 길찾기로 이동 정보를 구함) */
const DRIVE_CANDIDATES = 8;
/** 대안 A(조건 밖 가장 가까운 곳)를 찾을 때 길찾기해 볼 가까운 포인트 수 */
const NEAREST_CANDIDATES = 5;
/** 개별 예보가 없는 어종: 이 어종 출조 항구에서 이 거리 안의 예보 지점만 사용 */
const FALLBACK_HARBOR_KM = 40;
const OTHER_FISH = "기타어종";

/** 최종 추천 1곳의 서버 쪽 정보 (순위 계산 결과 + 출항지 + 이동 정보) */
type FinalSpot = RankedSpot & { harbor: NearbyHarbor | null; drive: DriveInfo | null };

/** 후보를 찾을 때 공통으로 쓰는 값 */
type SearchContext = {
  slots: IndexSlot[];
  dates: string[];
  timeOfDay: TimePreference;
  base: UserLocation | null; // 거리·이동 기준 위치
  session: DriveSession | null; // 길찾기 (기준 위치가 있을 때만)
};

function reply(body: RecommendResponse, status = 200) {
  return Response.json(body, { status });
}

// ── 받은 값 검사 ─────────────────────────────────────────────────────
function readLocation(raw: unknown): UserLocation | null {
  const loc = raw as Partial<UserLocation> | null;
  const lat = Number(loc?.lat);
  const lng = Number(loc?.lng);
  if (!loc || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }
  return {
    lat,
    lng,
    label: String(loc.label ?? "내 위치").slice(0, 40),
    source: loc.source === "search" ? "search" : "gps",
  };
}

function readLimits(req: SpotRequest): TravelLimits {
  const read = (v: unknown, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? Math.round(v) : null;
  return { minutes: read(req.maxTravelMinutes, 24 * 60), km: read(req.maxDistanceKm, 1000) };
}

/** 그 날짜가 빨간 금어기(포획 금지)인지 */
function isRedClosed(species: Species, dateKey: string): boolean {
  return getCatchSeasonWarning(species, dateKeyToNoon(dateKey))?.level === "red";
}

/** 예보 어종 이름("우럭") → species.json 어종 (앱이 채비·금어기 정보를 아는 어종만) */
function speciesOfFish(fishName: string): Species | null {
  return SPECIES.find((sp) => isSameSpecies(fishName, sp)) ?? null;
}

// ── AI 설명 쓰기 ─────────────────────────────────────────────────────
const EXPLAIN_SYSTEM = `당신은 낚시 앱 "피쉬로그"의 포인트 추천 해설 도우미입니다.
코드가 바다낚시지수 데이터로 이미 고른 포인트에 대해, 각 포인트마다 다음을 쓰세요.
- reason: 이 포인트를 추천하는 이유 2~4문장. 낚시지수, 물때, 파고, 수온, 이동 시간, 날짜·시간대 등 주어진 값을 근거로.
- strategy: 그날 상황에 맞춘 공략법 2~4문장. 그 포인트의 대상_어종 채비정보(채비·미끼·바늘·팁)를 그 포인트의 상황(파고, 물때, 수온, 시간대, 갯바위/선상)에 맞게 적용.

[반드시 지킬 것]
- 주어진 포인트 이름, 출항지 이름, 이동 정보의 항구·목적지 이름 외의 장소(다른 포인트, 항구, 섬, 지역명)는 절대 언급하지 마세요.
- 주어진 데이터에 없는 숫자·사실(어획량, 조과 소식, 날씨, 배편 시간표 등)을 지어내지 마세요. 값이 null이면 그 항목은 언급하지 마세요.
- 순위를 바꾸거나 포인트를 빼거나 더하지 마세요. rank 값 그대로 하나씩 작성하세요.
- 낚시지수가 "나쁨" 이하이면 무리하지 말라는 주의를 함께 쓰세요.
- 이동 시간은 "약 2시간 10분"처럼 시간·분으로 말하세요.
- 이동.배_필요가 true이면: 배를 타야 하는 섬 포인트라는 것, 차로 어느 항구까지 가는지, 배 시간은 추정이라는 것, 배편 시간은 선사·여객선 시간표를 확인해야 한다는 것을 reason에 꼭 쓰세요.
- 이동이 "차와 배로 가는 길을 못 찾음"이면 바다를 건너야 해서 가기 어렵다는 점을 알려 주세요.
- 이동_조건_충족이 false이면: 사용자의 이동 조건을 넘는 곳이라는 것과 실제 걸리는 시간을 분명히 쓰세요. 이때 "가깝다", "무난하다", "부담 없다", "금방" 같은 표현은 쓰지 마세요.
- 지수_기준이 기타어종이면: 이 어종의 개별 예보가 없어 기타어종 지수를 참고했다는 점을 한 번 밝히세요.
- 친근한 해요체로 쓰되 사용자 행동에 높임 '-시-'를 붙이지 마세요. 마크다운·이모지·목록 없이 평범한 문장만.`;

type ExplainItem = { rank: number; reason: string; strategy: string };

/** AI에게 줄 이동 정보 (값이 없으면 null) */
function travelForAi(drive: DriveInfo | null) {
  if (!drive || drive.status === "failed" || drive.status === "origin_no_road") return null;
  if (drive.status === "no_car_route") return "차와 배로 가는 길을 못 찾음 (바다 건너, 비행기·장거리 여객선 필요)";
  if (drive.status === "island") {
    return {
      배_필요: true,
      차_목적지_항구: drive.destName,
      차_이동거리_km: drive.distanceKm,
      차_걸리는_시간_분: drive.durationMin,
      배_직선_해상거리_km: drive.ship.seaKm,
      배_이동_추정_분: drive.ship.estMinutes,
      합계_추정_분: drive.durationMin + drive.ship.estMinutes,
    };
  }
  return {
    배_필요: false,
    차_목적지: drive.destName,
    차_이동거리_km: drive.distanceKm,
    걸리는_시간_분: drive.durationMin,
  };
}

async function explainSpots(
  spots: FinalSpot[],
  opts: { speciesLabel: string; base: UserLocation | null; limits: TravelLimits; gradeBasis: string | null },
) {
  const input = {
    요청_어종: opts.speciesLabel,
    // 거리의 기준: GPS면 "사용자의 현재 위치", 검색했으면 그 지명 (AI가 "내 위치"라고 잘못 말하지 않게)
    거리_기준: opts.base ? (opts.base.source === "gps" ? "사용자의 현재 위치" : opts.base.label) : null,
    이동_조건: formatLimit(opts.limits),
    추천포인트: spots.map((s, i) => ({
      rank: i + 1,
      포인트: s.pointName,
      대상_어종: s.species.name_ko,
      지수_기준: opts.gradeBasis ? `${opts.gradeBasis} 지수 (이 어종은 개별 예보가 없음)` : "해당 어종 지수",
      채비정보: s.species.rig, // method, bait, hook, tip
      시즌: s.species.season,
      낚시방식: s.method,
      날짜: `${s.date} ${formatDateKeyShort(s.date)}`,
      시간대: formatSession(s.session) || null,
      낚시지수: s.grade,
      물때: s.tide,
      파고: s.waveHeight,
      수온: s.waterTemp,
      거리_기준에서_직선거리_km: s.distanceKm,
      이동: travelForAi(s.drive), // 거리_기준에서 (선상은 출항지까지, 섬은 항구까지 차 + 배)
      이동_조건_충족: hasLimits(opts.limits)
        ? meetsLimits(getTravel(s.distanceKm, s.drive), opts.limits)
        : null,
      가까운_출항지: s.harbor
        ? { 이름: s.harbor.name, 포인트에서_거리_km: s.harbor.distanceKm }
        : null,
    })),
  };

  const ranks = spots.map((_, i) => i + 1);
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system: EXPLAIN_SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(input, null, 2) }],
    output_config: {
      effort: "low",
      // 응답 모양을 JSON으로 고정: { spots: [{ rank, reason, strategy }] }
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            spots: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  rank: { type: "integer", enum: ranks },
                  reason: { type: "string" },
                  strategy: { type: "string" },
                },
                required: ["rank", "reason", "strategy"],
                additionalProperties: false,
              },
            },
          },
          required: ["spots"],
          additionalProperties: false,
        },
      },
    },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });

  if (response.stop_reason === "refusal") throw new Error("refusal");
  const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const parsed = JSON.parse(text) as { spots: ExplainItem[] };
  return new Map(parsed.spots.map((s) => [s.rank, s]));
}

/** AI 설명 (실패해도 데이터는 그대로 보여줌) */
async function tryExplain(spots: FinalSpot[], opts: Parameters<typeof explainSpots>[1]) {
  if (spots.length === 0) return { explained: new Map<number, ExplainItem>(), aiFailed: false };
  try {
    return { explained: await explainSpots(spots, opts), aiFailed: false };
  } catch (error) {
    console.error("[spots/recommend] AI 설명 실패:", error);
    return { explained: new Map<number, ExplainItem>(), aiFailed: true };
  }
}

// ── 후보 찾기 ────────────────────────────────────────────────────────

/** 후보에 출항지(선상)와 이동 정보를 붙임 */
async function attachHarborAndDrive(ctx: SearchContext, spots: RankedSpot[]): Promise<FinalSpot[]> {
  const withHarbor = spots.map((s) => ({
    ...s,
    harbor: s.method === "선상" ? findNearestHarbor(s, s.species.id) : null,
  }));
  if (!ctx.base) return withHarbor.map((s) => ({ ...s, drive: null }));
  const drives = await getDriveInfos(
    ctx.session,
    withHarbor.map((s) => getDriveTarget(s, s.harbor)),
  );
  return withHarbor.map((s, i) => ({ ...s, drive: drives[i] }));
}

/** 1차 후보 → 이동 정보 → 조건에 맞는 곳만 → 2차 순위 상위 count곳 */
async function findSpots(ctx: SearchContext, match: FishMatcher, limits: TravelLimits, count: number) {
  const { spots: candidates, timeFallback } = rankSpots({
    slots: ctx.slots,
    match,
    dates: ctx.dates,
    timeOfDay: ctx.timeOfDay,
    location: ctx.base,
    limit: ctx.base ? DRIVE_CANDIDATES : count,
    maxStraightKm: straightKmBound(limits),
  });
  const withDrive = await attachHarborAndDrive(ctx, candidates);
  const within = withDrive.filter((s) => meetsLimits(getTravel(s.distanceKm, s.drive), limits));
  return { spots: rerankByDrive(within, count), all: withDrive, timeFallback };
}

/** 대안 A: 조건과 상관없이 이동 시간이 가장 짧은 포인트 1곳 */
async function findNearest(ctx: SearchContext, match: FishMatcher): Promise<FinalSpot | null> {
  if (!ctx.base) return null;
  const { spots } = rankSpots({
    slots: ctx.slots,
    match,
    dates: ctx.dates,
    timeOfDay: ctx.timeOfDay,
    location: ctx.base,
    limit: Infinity,
  });
  const nearest = spots
    .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
    .slice(0, NEAREST_CANDIDATES);
  const withDrive = await attachHarborAndDrive(ctx, nearest);
  const reachable = withDrive
    .map((s) => ({ s, travel: getTravel(s.distanceKm, s.drive) }))
    .filter((x) => x.travel !== null)
    .sort((a, b) => a.travel!.minutes - b.travel!.minutes);
  return reachable[0]?.s ?? null;
}

/** 이동 조건을 넘는 정도 설명: "이동 1시간 이내 조건보다 3시간 8분 더 걸려요 (실제 4시간 8분)" */
function describeOverLimit(spot: FinalSpot, limits: TravelLimits): string | null {
  const travel = getTravel(spot.distanceKm, spot.drive);
  if (!travel || meetsLimits(travel, limits)) return null;
  const limitText = formatLimit(limits);
  const est = travel.estimated ? ", 추정" : "";
  if (limits.minutes !== null && travel.minutes > limits.minutes) {
    return `${limitText} 조건보다 ${formatDuration(travel.minutes - limits.minutes)} 더 걸려요 (실제 ${formatDuration(travel.minutes)}${est})`;
  }
  return `${limitText} 조건보다 ${travel.km - (limits.km ?? 0)}km 더 멀어요 (실제 ${travel.km}km${est})`;
}

function toRecommended(
  s: FinalSpot,
  i: number,
  explained: Map<number, ExplainItem>,
  extra: { gradeBasis: string | null; overLimit: string | null },
): RecommendedSpot {
  return {
    rank: i + 1,
    pointName: s.pointName,
    lat: s.lat,
    lng: s.lng,
    method: s.method,
    date: s.date,
    session: formatSession(s.session),
    targetFish: s.fishName === OTHER_FISH ? s.species.name_ko : s.fishName,
    grade: s.grade,
    gradeLevel: s.gradeLevel,
    gradeBasis: extra.gradeBasis,
    tide: s.tide,
    waveHeight: s.waveHeight,
    waterTemp: s.waterTemp,
    distanceKm: s.distanceKm,
    drive: s.drive,
    overLimit: extra.overLimit,
    harbor: s.harbor,
    reason: explained.get(i + 1)?.reason ?? "",
    strategy: explained.get(i + 1)?.strategy ?? "",
  };
}

/** 이동 정보가 하나도 없을 때 이유 안내 */
function driveNotice(spots: FinalSpot[]): string | null {
  const drives = spots.map((s) => s.drive).filter((d): d is DriveInfo => d !== null);
  if (drives.length === 0 || drives.some((d) => d.status === "ok" || d.status === "island")) return null;
  if (drives.some((d) => d.status === "origin_no_road")) {
    return "출발 위치 주변에 도로가 없어 차 경로를 계산하지 못했어요. 직선거리로 어림해서 순위를 정했어요. 출발지를 시·군 이름으로 입력하면 정확해져요.";
  }
  if (drives.some((d) => d.status === "failed")) {
    return "길찾기 서버에서 답을 받지 못해 직선거리로 어림해서 순위를 정했어요.";
  }
  return "후보 포인트가 모두 바다 건너라 차와 배로 이어지는 길을 찾지 못했어요. 직선거리로 순위를 정했어요.";
}

// ── 요청 처리 ────────────────────────────────────────────────────────
export async function POST(request: Request) {
  let req: SpotRequest;
  let location: UserLocation | null;
  try {
    const body = await request.json();
    req = body?.request;
    location = readLocation(body?.location);
  } catch {
    return reply({ status: "error", message: "요청 형식이 올바르지 않아요." }, 400);
  }

  const anySpecies = req?.speciesId === ANY_SPECIES;
  const species = anySpecies ? null : (getSpeciesById(String(req?.speciesId)) ?? null);
  if (!anySpecies && !species) return reply({ status: "error", message: "어종 정보가 올바르지 않아요." }, 400);
  const speciesName = species?.name_ko ?? "아무 어종";

  const allowedDates = getKstDateKeys(7);
  let dates = (Array.isArray(req.dates) ? req.dates : []).filter((d) => allowedDates.includes(d));
  if (dates.length === 0) dates = allowedDates;
  const methods: FishingMethod[] =
    req.method === "갯바위" || req.method === "선상" ? [req.method] : ["갯바위", "선상"];

  const notices: string[] = [];
  const base = req.locationIntent !== "anywhere" ? location : null;
  let limits = readLimits(req);
  if (hasLimits(limits) && !base) {
    notices.push("출발 위치를 몰라서 이동 조건은 빼고 찾았어요.");
    limits = { minutes: null, km: null };
  }

  // ① 금어기 검사 (어종을 정했을 때): 빨간 금어기 날짜는 빼고, 노란 안내는 함께 보여줌
  let seasonNotice: SeasonWarning | null = null;
  let openDates = dates;
  if (species) {
    let redWarning: SeasonWarning | null = null;
    openDates = [];
    for (const d of dates) {
      const w = getCatchSeasonWarning(species, dateKeyToNoon(d));
      if (w?.level === "red") {
        redWarning = w; // 이 날짜는 금어기 → 추천에서 제외
        continue;
      }
      if (w?.level === "yellow" && !seasonNotice) seasonNotice = w;
      openDates.push(d);
    }
    if (openDates.length === 0 && redWarning) {
      return reply({ status: "closed", speciesName, warning: redWarning });
    }
    if (openDates.length < dates.length) {
      notices.push(
        `${dates.filter((d) => !openDates.includes(d)).map(formatDateKeyShort).join(", ")}은(는) ${speciesName} 금어기라 추천에서 뺐어요.`,
      );
    }
  }

  // ② 바다낚시지수 가져오기 (갯바위·선상 둘 다면 두 번 — API가 동시 요청에 약해서 차례로)
  let slots: IndexSlot[] = [];
  const failedMethods: FishingMethod[] = [];
  let lastError: unknown;
  for (const m of methods) {
    try {
      slots.push(...(await getFishingIndex(m)));
    } catch (error) {
      failedMethods.push(m);
      lastError = error;
    }
  }
  if (failedMethods.length === methods.length) {
    console.error("[spots/recommend] 바다낚시지수 실패:", lastError);
    return reply(
      {
        status: "error",
        message:
          lastError instanceof FishingIndexError && lastError.message.includes("키가 설정")
            ? lastError.message
            : "바다낚시지수 서버가 지금 응답하지 않아요. 잠시 후 다시 시도해 주세요.",
      },
      502,
    );
  }
  if (failedMethods.length > 0) {
    notices.push(`${failedMethods.join("·")} 예보를 불러오지 못해 나머지로만 추천했어요.`);
  }

  // ③ 어떤 예보 줄을 쓸지 정하기
  let match: FishMatcher;
  let gradeBasis: string | null = null;
  if (!species) {
    // 아무 어종: 앱이 채비·금어기를 아는 어종 전부 (그날 금어기인 어종은 제외)
    match = (s) => {
      const sp = speciesOfFish(s.fishName);
      return sp && !isRedClosed(sp, s.date) ? sp : null;
    };
  } else if (slots.some((s) => isSameSpecies(s.fishName, species))) {
    match = (s) => (isSameSpecies(s.fishName, species) ? species : null);
  } else {
    // 개별 예보가 없는 어종(주꾸미·갑오징어 등): 이 어종을 다루는 출항지(harbors.json) 근처
    // 예보 지점의 '기타어종' 지수로 대신 — 출항지 기준이라 선상을 우선
    const harbors = HARBORS.filter((h) => h.species.includes(species.id));
    const nearPoints = new Set(
      slots
        .filter((s) => s.fishName === OTHER_FISH && harbors.some((h) => haversineKm(h, s) <= FALLBACK_HARBOR_KM))
        .map((s) => s.pointName),
    );
    if (nearPoints.size === 0) {
      return reply({
        status: "nodata",
        message: `바다낚시지수는 아직 ${withObject(speciesName)} 예보하지 않아요. (지금 예보되는 어종: ${listForecastFish(slots).join(", ")})`,
      });
    }
    if (req.method === "상관없음") {
      const boat = slots.filter((s) => s.method === "선상");
      if (boat.length > 0) slots = boat;
    }
    match = (s) => (s.fishName === OTHER_FISH && nearPoints.has(s.pointName) ? species : null);
    gradeBasis = OTHER_FISH;
    notices.push(
      `${withTopic(speciesName)} 바다낚시지수 개별 예보가 없어요. ${speciesName} 출조 항구 근처 예보 지점의 '기타어종' 지수와 바다 상황으로 골랐어요.`,
    );
  }

  // 이 기간에 데이터가 아예 없으면 (이동 조건과 상관없이) 안내
  const ctx: SearchContext = {
    slots,
    dates: openDates,
    timeOfDay: req.timeOfDay,
    base,
    session: base ? createDriveSession(base) : null,
  };
  const hasData =
    rankSpots({ slots, match, dates: openDates, timeOfDay: req.timeOfDay, location: null, limit: 1 })
      .spots.length > 0;
  if (!hasData) {
    const coveredAtAll = species ? slots.some((s) => isSameSpecies(s.fishName, species)) : true;
    return reply({
      status: "nodata",
      message: coveredAtAll
        ? `이 기간에는 ${species ? `${speciesName} ` : ""}낚시지수 예보가 있는 포인트가 없어요. 기간을 바꿔서 다시 물어봐 주세요.`
        : `바다낚시지수는 아직 ${withObject(speciesName)} 예보하지 않아요. (지금 예보되는 어종: ${listForecastFish(slots).join(", ")})`,
    });
  }

  // ④ 후보 → 이동 정보 → 이동 조건 → 최종 3곳
  const { spots: found, all, timeFallback } = await findSpots(ctx, match, limits, 3);
  if (timeFallback) {
    notices.push("바다낚시지수는 오전·오후로만 예보돼요. 원하는 시간대 예보가 없어 전체 시간대에서 골랐어요.");
  }
  if (req.timeOfDay === "night") {
    notices.push("바다낚시지수에는 밤 시간 예보가 없어 오후 예보를 기준으로 골랐어요.");
  }
  const explainOpts = { speciesLabel: speciesName, base, limits, gradeBasis };

  // ── 조건에 맞는 곳이 없음 → 억지로 추천하지 않고 정직하게 + 대안 ──
  if (found.length === 0) {
    const limitText = formatLimit(limits) ?? "";
    const originName = base?.source === "gps" ? "내 위치" : req.placeName || base?.label || "출발지";
    const limitPhrase = [
      limits.minutes !== null ? formatDuration(limits.minutes) : null,
      limits.km !== null ? `${limits.km}km` : null,
    ]
      .filter(Boolean)
      .join("·");

    // 대안 A: 조건은 넘지만 가장 빨리 갈 수 있는 같은 어종 포인트
    const nearest = await findNearest(ctx, match);
    // 대안 B: 조건 안에서 지수가 좋은 다른 어종 (한 어종을 찾았을 때만)
    const others = species
      ? (
          await findSpots(
            ctx,
            (s) => {
              const sp = speciesOfFish(s.fishName);
              return sp && sp.id !== species.id && !isRedClosed(sp, s.date) ? sp : null;
            },
            limits,
            3,
          )
        ).spots
      : [];

    const { explained, aiFailed } = await tryExplain(nearest ? [nearest] : [], explainOpts);
    const nearestTravel = nearest ? getTravel(nearest.distanceKm, nearest.drive) : null;
    const driveMsg = driveNotice(all);
    if (driveMsg) notices.push(driveMsg);

    return reply({
      status: "none_within",
      speciesName,
      message: `${originName}에서 ${limitPhrase} 안에 갈 수 있는 곳 중 ${species ? `${speciesName} ` : ""}낚시지수 예보가 있는 포인트가 없어요.`,
      limitText,
      nearest: nearest
        ? toRecommended(nearest, 0, explained, { gradeBasis, overLimit: describeOverLimit(nearest, limits) })
        : null,
      otherFish: others.map((s): AltFish => {
        const travel = getTravel(s.distanceKm, s.drive);
        return {
          fishName: s.fishName,
          pointName: s.pointName,
          grade: s.grade,
          gradeLevel: s.gradeLevel,
          date: s.date,
          session: formatSession(s.session),
          travelMinutes: travel?.minutes ?? null,
          travelEstimated: travel?.estimated ?? false,
        };
      }),
      // "조건 늘려서 다시 찾기": 대안 A가 들어오도록 30분(또는 10km) 단위로 올림
      retryLimits: nearestTravel
        ? {
            maxTravelMinutes:
              limits.minutes !== null ? Math.ceil((nearestTravel.minutes + 1) / 30) * 30 : null,
            maxDistanceKm: limits.km !== null ? Math.ceil((nearestTravel.km + 1) / 10) * 10 : null,
          }
        : null,
      notices,
      aiFailed,
    });
  }

  const driveMsg = driveNotice(found);
  if (driveMsg) notices.push(driveMsg);

  // ⑤ AI 설명 (실패해도 데이터는 그대로 보여줌)
  const { explained, aiFailed } = await tryExplain(found, explainOpts);

  return reply({
    status: "ok",
    speciesName,
    anySpecies,
    spots: found.map((s, i) => toRecommended(s, i, explained, { gradeBasis, overLimit: null })),
    notices,
    seasonNotice,
    aiFailed,
  });
}
