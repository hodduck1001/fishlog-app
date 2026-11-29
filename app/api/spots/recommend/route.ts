// POST /api/spots/recommend   body: { request: SpotRequest, location: UserLocation | null }
// 2~5단계: "사실은 데이터에서, 설명은 AI가"
//   ⓪ 민물 어종이면 "바다낚시만 지원" 안내
//   ① 금어기 검사 (lib/season.ts 공용 함수) → 요청 기간이 전부 금어기면 추천 대신 빨간 경고
//      요청한 낚시 방식으로 낚을 채비가 species.json에 없는 어종이면 → 다른 방식으로 바꾸지 않고 정직하게 안내
//      낚시지수가 없는 바다 어종(lib/api-species-map.ts 매칭표에 없음)이면 → 억지로 포인트를 고르지 않고
//        · 선상(또는 상관없음): 그 어종을 출조하는 출항지(harbors.json)
//        · 갯바위·방파제: 바다낚시지수 "갯바위" 예보 지점 위치를 연안 후보로 (먼바다 지점 제외, 없으면 "데이터 없음")
//      → 이동 조건 → 제철·금어기 OK인 날짜 → 조석예보 물때 점수(lib/tide-score.ts)로 "장소 + 추천 날짜" 상위 3곳
//   ② 바다낚시지수 API(공공데이터) → 찾는 어종·날짜의 줄만 → 1차 순위(지수 + 직선거리)로 후보 8곳
//      (API 어종명 ↔ 앱 어종은 매칭표로 연결, 아무 어종이면 요청한 방식·낚시법에 맞는 어종만)
//      방파제 요청은 gubun=갯바위로 조회, 갯바위·방파제 요청이면 선상 줄·먼바다 지점은 쓰지 않음
//   ③ 선상이면 가까운 출항지(data/harbors.json) 매칭
//   ④ 카카오 길찾기로 후보마다 이동 정보 (섬이면 차로 항구까지 + 배 추정)
//      → 이동 조건(예: 1시간 이내)에 맞는 곳만 → 2차 순위(지수 + 이동 시간)로 최종 3곳 (코드가 결정)
//      → 조건에 맞는 곳이 없으면 억지로 추천하지 않고 "없음" + 대안 A(가장 가까운 곳) + 대안 B(다른 어종)
//   ⑤ 최종 포인트마다 그날 조석(가장 가까운 조석 예보지점의 만조·간조, 음력 물때, 물살) 붙이기
//      → Claude에게 정해진 포인트 데이터 + species.json 채비 정보(요청 방식에 맞는 채비·낚시대만)를 주고 "추천 이유 + 공략법" 작성
//      (AI는 순위를 바꾸거나 다른 장소를 추가할 수 없음 — 이미 정해진 곳에 대한 설명만 씀)
//   ⑥ 최종 검사: 응답 직전에 카드마다 낚시 방식이 요청과 같은지 다시 확인 → 다르면 빼고 로그
//
// 2026-11-29 버그 수정: "진도 근처 갯바위나 방파제 바다루어낚시"에 선상 출항지·선상 다운샷 채비를 추천하던 문제
//   원인 ① 낚시지수가 없는 어종은 요청 방식과 상관없이 선상 출항지(harbors.json)로 바꿔서 추천했음
//        ② AI에게 어종 채비 전체(선상·연안·루어·찌 모두)를 넘겨서 선상 채비를 골라 씀
//        ③ 낚시법(루어·찌·원투)은 아예 뽑지 않았음

import Anthropic from "@anthropic-ai/sdk";
import { getSpeciesById, type Species } from "@/lib/species";
import {
  getCatchSeasonWarning,
  getClosedSeasonFit,
  getPeakSeasonFit,
  type SeasonWarning,
} from "@/lib/season";
import {
  getFishingIndex,
  FishingIndexError,
  formatSession,
  isOffshorePoint,
  type IndexSlot,
} from "@/lib/fishing-index";
import { hasFishingIndex, isFreshwater, speciesIdOfApiFish } from "@/lib/api-species-map";
import { rankSpots, rerankByDrive, type FishMatcher, type RankedSpot } from "@/lib/spot-ranking";
import { HARBORS, findNearestHarbor, type NearbyHarbor } from "@/lib/harbors";
import {
  createDriveSession,
  getDriveInfos,
  getDriveTarget,
  type DriveSession,
  type DriveTarget,
} from "@/lib/drive-route";
import { haversineKm } from "@/lib/geo";
import { mulddaeLabel, tideLabel, tideMeaning } from "@/lib/tide";
import { getTideDays } from "@/lib/tide-forecast";
import { TIDE_SCORE_BASE, TRAVEL_MINUTES_PER_POINT, scoreTideDay } from "@/lib/tide-score";
import { withTopic } from "@/lib/korean";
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
  describeStyle,
  filterRig,
  gubunsOf,
  isShoreRequest,
  speciesFits,
  type FilteredRig,
  type FishingTypePref,
  type TechniquePref,
} from "@/lib/fishing-style";
import {
  ANY_SPECIES,
  type AltFish,
  type DriveInfo,
  type FishingMethod,
  type RecommendResponse,
  type RecommendedHarbor,
  type RecommendedSpot,
  type SpotRequest,
  type TideDayInfo,
  type TimePreference,
  type UserLocation,
} from "@/lib/spots-types";

const MODEL = "claude-sonnet-5-5";
const client = new Anthropic();

/** 1차 순위에서 남길 후보 수 (이 후보들만 카카오 길찾기로 이동 정보를 구함) */
const DRIVE_CANDIDATES = 8;
/** 대안 A(조건 밖 가장 가까운 곳)를 찾을 때 길찾기해 볼 가까운 포인트 수 */
const NEAREST_CANDIDATES = 5;
/** 낚시지수가 없는 어종: 길찾기해 볼 가까운 출항지·연안 후보 수 / 보여 줄 수 */
const HARBOR_CANDIDATES = 5;
const HARBOR_PICKS = 3;

const FISHING_TYPES: FishingTypePref[] = ["갯바위", "방파제", "선상", "상관없음"];
const TECHNIQUES: TechniquePref[] = ["루어", "찌", "원투", "상관없음"];

/** 최종 추천 1곳의 서버 쪽 정보 (순위 계산 결과 + 출항지 + 이동 정보) */
type FinalSpot = RankedSpot & { harbor: NearbyHarbor | null; drive: DriveInfo | null };
/** + 그날 조석 (만조·간조·물때·물살) — 화면과 AI 설명에 씀 */
type TidedSpot = FinalSpot & { tideDay: TideDayInfo | null };

/** 요청한 낚시 스타일 (방식 + 낚시법) */
type Style = { fishingType: FishingTypePref; technique: TechniquePref };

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

/** 낚시 방식·낚시법 (예전 화면이 method: "갯바위"|"선상"로 보낸 요청도 받아 줌) */
function readStyle(req: SpotRequest): Style {
  const legacy = (req as { method?: unknown }).method;
  const type = FISHING_TYPES.includes(req.fishingType) ? req.fishingType : legacy === "갯바위" || legacy === "선상" ? legacy : "상관없음";
  return { fishingType: type, technique: TECHNIQUES.includes(req.technique) ? req.technique : "상관없음" };
}

/** 그 날짜가 빨간 금어기(포획 금지)인지 */
function isRedClosed(species: Species, dateKey: string): boolean {
  return getCatchSeasonWarning(species, dateKeyToNoon(dateKey))?.level === "red";
}

/** 예보 어종 이름("우럭") → species.json 어종 (매칭표 lib/api-species-map.ts에 있는 어종만) */
function speciesOfFish(fishName: string): Species | null {
  const id = speciesIdOfApiFish(fishName);
  return id ? (getSpeciesById(id) ?? null) : null;
}

/** 카드 한 장의 낚시 방식 (채비를 거를 때 씀): 선상 카드 → 선상, 갯바위 카드 → 요청이 방파제면 방파제, 아니면 갯바위 */
function cardType(method: FishingMethod, requested: FishingTypePref): FishingTypePref {
  if (method === "선상") return "선상";
  return requested === "방파제" ? "방파제" : "갯바위";
}

/** 그 어종의 채비 정보 중 이 카드 방식·요청 낚시법에 맞는 것만 (AI 입력용 이름으로) */
function rigForAi(r: FilteredRig) {
  return { 채비: r.method, 낚시대: r.rod, 미끼: r.bait, 바늘: r.hook, 팁: r.tip };
}

/**
 * ⑥ 최종 검사: 카드의 낚시 방식이 요청과 다르면 빼고 로그를 남김
 * (갯바위·방파제 요청에 선상 카드, 선상 요청에 갯바위 카드, 연안 요청에 먼바다 지점 카드)
 */
function keepRequestedStyle<T extends { method: FishingMethod; pointName: string }>(
  cards: T[],
  fishingType: FishingTypePref,
  where: string,
): T[] {
  const allowed = gubunsOf(fishingType);
  const shore = isShoreRequest(fishingType);
  return cards.filter((c) => {
    const ok = allowed.includes(c.method) && !(shore && isOffshorePoint(c.pointName));
    if (!ok) {
      console.warn(`[spots/recommend] 최종 검사: 요청(${fishingType})과 다른 카드를 뺐어요 — ${where}: ${c.pointName} (${c.method})`);
    }
    return ok;
  });
}

/** 요청한 방식으로 낚을 채비가 없는 어종 안내 (다른 방식으로 바꿔서 추천하지 않음) */
function noStyleMessage(species: Species, fishingType: FishingTypePref): string {
  const name = species.name_ko;
  if (fishingType === "선상") {
    return `species.json의 ${name} 채비 정보에는 선상(배낚시) 방법이 없어요. 선상 포인트로는 추천하지 못해요. 갯바위·방파제로 다시 물어봐 주세요.`;
  }
  return `species.json의 ${name} 채비 정보에는 갯바위·방파제(연안) 낚시 방법이 없어요(선상 위주 어종). 이 조건으로 추천할 연안 포인트 데이터가 없어요. 선상으로 다시 물어봐 주세요.`;
}

// ── AI 설명 쓰기 ─────────────────────────────────────────────────────
/** 물때 표기 규칙 (포인트 카드·출항지 카드 공용) */
const TIDE_WORDING = `- 물때를 말할 때는 "사리(대조기)", "조금(소조기)", "중간 물때"로 쓰세요 (괄호 앞이 낚시인이 쓰는 말).
  "대조기", "소조기", "중조기"만 따로 쓰지 마세요. 입력의 물때 값도 이 표기로 되어 있어요.
  조사는 괄호 앞 낱말에 맞추세요: "조금(소조기)이라", "조금(소조기)이에요", "사리(대조기)라", "사리(대조기)예요".`;

/** 채비 규칙 (요청한 방식에 맞는 채비·낚시대만) */
const RIG_RULES = `- 채비정보에는 이 카드의 낚시 방식과 사용자가 요청한 낚시법에 맞는 채비·낚시대·미끼만 들어 있어요.
  strategy에는 채비정보에 있는 채비·낚시대만 쓰고, 그 밖의 채비(예: 갯바위 카드에 선상 채비, 루어 요청에 찌·카드채비)는 절대 언급하지 마세요.
  채비정보.채비가 비어 있으면 채비·미끼 이름을 지어내지 말고 시간대·물때·포인트 운용 위주로 쓰세요.
  이때 "채비 정보가 없다", "요청과 다르다" 같은 앱 내부 사정은 문장에 쓰지 마세요 (화면에 따로 안내해요).
  채비정보.낚시대가 있으면 한 번 추천해도 돼요.`;

const EXPLAIN_SYSTEM = `당신은 낚시 앱 "피쉬로그"의 포인트 추천 해설 도우미입니다.
코드가 바다낚시지수 데이터로 이미 고른 포인트에 대해, 각 포인트마다 다음을 쓰세요.
- reason: 이 포인트를 추천하는 이유 2~4문장. 낚시지수, 물때, 파고, 수온, 이동 시간, 날짜·시간대 등 주어진 값을 근거로.
- strategy: 그날 상황에 맞춘 공략법 2~4문장. 그 포인트의 대상_어종 채비정보(채비·낚시대·미끼·바늘·팁)를 그 포인트의 상황(파고, 물때, 수온, 시간대, 낚시방식)에 맞게 적용.
  물때가 있으면 strategy 안에 "물때(물살 세기) → 이 어종·낚시방식에 어떤 영향 → 그래서 채비를 어떻게" 를 잇는 문장을 딱 한 문장 넣으세요. 물살 세기는 물때_뜻을 따르세요.
  예) "조금(소조기)이라 물살이 약해서 우럭 선상 바닥낚시에 유리하니, 봉돌을 바닥에 붙여 천천히 끌어 보세요."
  예) "사리(대조기)라 물살이 빨라 갯바위 감성돔에는 좋지만 채비가 흐르기 쉬우니, 수중찌를 무겁게 써서 밑밥과 동조시키세요."
  조석(만조·간조 시각)이 있으면 들물·날물 공략 타이밍을 말할 때 그 시각을 쓸 수 있어요. 시각은 주어진 값 그대로만 쓰세요.

[반드시 지킬 것]
- 낚시방식이 "갯바위"인 카드는 갯바위·방파제(연안)에서 하는 낚시로만 쓰세요. 배·선상·출항 이야기는 하지 마세요.
${RIG_RULES}
${TIDE_WORDING}
- 주어진 포인트 이름, 출항지 이름, 이동 정보의 항구·목적지 이름 외의 장소(다른 포인트, 항구, 섬, 지역명)는 절대 언급하지 마세요.
- 주어진 데이터에 없는 숫자·사실(어획량, 조과 소식, 날씨, 배편 시간표 등)을 지어내지 마세요. 값이 null이면 그 항목은 언급하지 마세요.
- 순위를 바꾸거나 포인트를 빼거나 더하지 마세요. rank 값 그대로 하나씩 작성하세요.
- 낚시지수가 "나쁨" 이하이면 무리하지 말라는 주의를 함께 쓰세요.
- 이동 시간은 "약 2시간 10분"처럼 시간·분으로 말하세요.
- 이동.배_필요가 true이면: 배를 타야 하는 섬 포인트라는 것, 차로 어느 항구까지 가는지, 배 시간은 추정이라는 것, 배편 시간은 선사·여객선 시간표를 확인해야 한다는 것을 reason에 꼭 쓰세요.
- 이동이 "차와 배로 가는 길을 못 찾음"이면 바다를 건너야 해서 가기 어렵다는 점을 알려 주세요.
- 이동_조건_충족이 false이면: 사용자의 이동 조건을 넘는 곳이라는 것과 실제 걸리는 시간을 분명히 쓰세요. 이때 "가깝다", "무난하다", "부담 없다", "금방" 같은 표현은 쓰지 마세요.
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

/** AI에게 줄 조석 정보 */
function tideForAi(t: TideDayInfo | null) {
  if (!t) return null;
  return {
    예보지점: t.stationName,
    만조_시각: t.highs.map((h) => h.time),
    간조_시각: t.lows.map((l) => l.time),
    음력_물때: `${mulddaeLabel(t.mulddae)} (${t.mulddaeStyle} 셈법)`,
    물살: t.smallRange ? "조차가 작은 바다라 물살 영향 적음" : t.strength,
  };
}

/**
 * Claude에게 설명 요청 (포인트 카드·출항지 카드 공용).
 * 응답 모양을 JSON으로 고정: { spots: [{ rank, reason, strategy }] } — rank는 1~count만 허용
 */
async function requestExplanations(system: string, input: unknown, count: number) {
  const ranks = Array.from({ length: count }, (_, i) => i + 1);
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system,
    messages: [{ role: "user", content: JSON.stringify(input, null, 2) }],
    output_config: {
      effort: "low",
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

type ExplainOpts = { speciesLabel: string; base: UserLocation | null; limits: TravelLimits; style: Style };

async function explainSpots(spots: TidedSpot[], opts: ExplainOpts) {
  const { fishingType, technique } = opts.style;
  const input = {
    요청_어종: opts.speciesLabel,
    요청_낚시방식: fishingType,
    요청_낚시법: technique,
    // 거리의 기준: GPS면 "사용자의 현재 위치", 검색했으면 그 지명 (AI가 "내 위치"라고 잘못 말하지 않게)
    거리_기준: opts.base ? (opts.base.source === "gps" ? "사용자의 현재 위치" : opts.base.label) : null,
    이동_조건: formatLimit(opts.limits),
    추천포인트: spots.map((s, i) => ({
      rank: i + 1,
      포인트: s.pointName,
      대상_어종: s.species.name_ko,
      // 이 카드의 방식(선상/갯바위·방파제)과 요청 낚시법에 맞는 채비·낚시대만 (lib/fishing-style.ts)
      채비정보: rigForAi(filterRig(s.species, cardType(s.method, fishingType), technique)),
      시즌: s.species.season,
      낚시방식: s.method === "선상" ? "선상" : "갯바위(갯바위·방파제 연안)",
      날짜: `${s.date} ${formatDateKeyShort(s.date)}`,
      시간대: formatSession(s.session) || null,
      낚시지수: s.grade,
      물때: tideLabel(s.tide), // "사리(대조기)" / "조금(소조기)" / "중간 물때"
      물때_뜻: tideMeaning(s.tide), // 물살 세기 (lib/tide.ts, 카드 ⓘ 팝업과 같은 설명)
      조석: tideForAi(s.tideDay), // 조석예보 API (만조·간조 시각, 음력 물때, 조차로 판정한 물살)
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

  return requestExplanations(EXPLAIN_SYSTEM, input, spots.length);
}

/** AI 설명 (실패해도 데이터는 그대로 보여줌) */
async function tryExplain(spots: TidedSpot[], opts: ExplainOpts) {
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
function describeOverLimit(
  spot: { distanceKm: number | null; drive: DriveInfo | null },
  limits: TravelLimits,
): string | null {
  const travel = getTravel(spot.distanceKm, spot.drive);
  if (!travel || meetsLimits(travel, limits)) return null;
  const limitText = formatLimit(limits);
  const est = travel.estimated ? ", 추정" : "";
  if (limits.minutes !== null && travel.minutes > limits.minutes) {
    return `${limitText} 조건보다 ${formatDuration(travel.minutes - limits.minutes)} 더 걸려요 (실제 ${formatDuration(travel.minutes)}${est})`;
  }
  return `${limitText} 조건보다 ${travel.km - (limits.km ?? 0)}km 더 멀어요 (실제 ${travel.km}km${est})`;
}

/** 추천 포인트마다 그날 조석(가장 가까운 예보지점) 붙이기 — 실패하면 null (추천은 그대로) */
async function attachTide(spots: FinalSpot[]): Promise<TidedSpot[]> {
  const days = await Promise.all(spots.map((s) => getTideDays(s, [s.date])));
  return spots.map((s, i) => ({ ...s, tideDay: days[i].get(s.date) ?? null }));
}

function toRecommended(
  s: TidedSpot,
  i: number,
  explained: Map<number, ExplainItem>,
  overLimit: string | null,
): RecommendedSpot {
  return {
    rank: i + 1,
    pointName: s.pointName,
    lat: s.lat,
    lng: s.lng,
    method: s.method,
    date: s.date,
    session: formatSession(s.session),
    targetFish: s.fishName,
    grade: s.grade,
    gradeLevel: s.gradeLevel,
    tide: s.tide,
    tideDay: s.tideDay,
    waveHeight: s.waveHeight,
    waterTemp: s.waterTemp,
    distanceKm: s.distanceKm,
    drive: s.drive,
    overLimit,
    harbor: s.harbor,
    reason: explained.get(i + 1)?.reason ?? "",
    strategy: explained.get(i + 1)?.strategy ?? "",
  };
}

/** 이동 정보가 하나도 없을 때 이유 안내 */
function driveNotice(spots: { drive: DriveInfo | null }[]): string | null {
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

// ── AI 설명: 낚시지수가 없는 어종의 출항지(선상)·연안 후보(갯바위·방파제) 카드 ─────────

type PlaceKind = "harbor" | "shore";

function placeExplainSystem(kind: PlaceKind): string {
  const intro =
    kind === "harbor"
      ? `이 어종은 바다낚시지수(공공데이터) 예보가 없어서, 코드가 출조 출항지 목록·시즌·조석(물때)·이동 시간으로
출항지와 추천 날짜를 이미 골랐습니다. 사용자는 선상(배낚시)을 원해요. 각 출항지마다 다음을 쓰세요.`
      : `이 어종은 바다낚시지수(공공데이터) 예보가 없어서, 코드가 바다낚시지수의 "갯바위" 예보 지점 위치를
갯바위·방파제(연안) 후보로 쓰고 시즌·조석(물때)·이동 시간으로 장소와 추천 날짜를 이미 골랐습니다.
사용자는 갯바위·방파제(연안) 낚시를 원해요. 각 장소마다 다음을 쓰세요.`;
  const placeWord = kind === "harbor" ? "출항지" : "장소";
  const kindRules =
    kind === "harbor"
      ? `- reason의 첫 문장 또는 strategy의 끝에 "낚시지수가 없어 시즌과 물때로 추천했어요"라는 취지를 자연스럽게 한 번 넣으세요.`
      : `- reason의 첫 문장에 "낚시지수가 없어 바다낚시지수 갯바위 예보 지점 위치를 연안 후보로 골랐어요"라는 취지를 넣고,
  이 지점에서 이 어종이 잡힌다는 정보는 없으니 현지 조황과 출입 가능 여부를 확인하라고 한 번 말하세요.
- 배낚시·선상·출항·출항지 이야기는 하지 마세요. 단 이동.섬이라_여객선_필요가 true면 여객선으로 건너가야 한다는 점과 배편 시간표를 확인하라는 점은 쓰세요.
- "명소", "포인트로 유명" 같은 표현은 쓰지 마세요.`;
  return `당신은 낚시 앱 "피쉬로그"의 ${placeWord} 추천 해설 도우미입니다.
${intro}
- reason(추천 이유) 2~3문장: 왜 이 ${placeWord}와 이 날짜인지. 시즌(요청 기간이 제철인지), 물때·물살(물때_점수_이유), 이동 거리·시간을 근거로.
- strategy(상황별 공략법) 2~4문장: 그날 물때·물살에 맞춘 채비 운용(어종_정보.채비정보 활용) + 만조·간조 시각을 이용한 시간대 팁.
  예) "만조 18:54 전후 2시간, 물이 들어오는 시간대에 집중해 보세요."

[반드시 지킬 것]
${kindRules}
${RIG_RULES}
${TIDE_WORDING}
- "낚시지수가 좋다", 조황, "잘 잡힌다", "많이 나온다", "입질이 활발하다" 같은 표현은 쓰지 마세요. 조과를 장담하지 마세요.
- 주어진 데이터에 없는 수온·파고·날씨·조황·어획량·배편 정보를 지어내지 마세요.
- 시각·숫자는 주어진 값 그대로만 쓰세요. 조차는 m 단위(예: 약 4.3m)로 말해도 돼요.
- 물살 강함/보통/약함은 "그 예보지점의 7일 중 상대적인 세기"예요. 조차·물살을 다른 ${placeWord}나 다른 바다와 비교하지 마세요.
- 이동 시간은 "약 1시간 10분"처럼 시간·분으로 말하세요 ("70분"처럼 쓰지 마세요).
- 주어진 ${placeWord} 이름과 이동 정보의 항구 이름 외의 장소(다른 항구, 포인트, 섬, 지역명)는 언급하지 마세요. 순서를 바꾸거나 빼거나 더하지 마세요.
- 어종_정보.포획금지체장이 있으면 strategy에 방류 기준을 한 문장으로 넣으세요 (예: "전장 35cm 이하는 방류해야 해요").
  포획금지체장.참고(어획량 비율 예외 등)는 어업용 예외라 낚시인에게는 말하지 마세요.
- 어종_정보.특별주의가 있으면 그 내용을 한 문장으로 넣으세요.
- 이동이 null이면 이동 거리·시간은 말하지 마세요.
- 친근한 해요체로 쓰되 사용자 행동에 높임 '-시-'를 붙이지 마세요. 마크다운·이모지·목록 없이 평범한 문장만.`;
}

/** 설명을 붙이기 전의 장소 카드 */
type HarborPick = Omit<RecommendedHarbor, "rank" | "reason" | "strategy">;

/** AI에게 줄 장소 카드 데이터 (요청한 항목만) */
function harborExplainInput(
  species: Species,
  kind: PlaceKind,
  rig: FilteredRig,
  harbors: HarborPick[],
  opts: { base: UserLocation | null; seasonFitText: string; closedFitText: string; style: Style },
) {
  return {
    요청_어종: species.name_ko,
    요청_낚시방식: kind === "harbor" ? "선상" : opts.style.fishingType,
    요청_낚시법: opts.style.technique,
    거리_기준: opts.base ? (opts.base.source === "gps" ? "사용자의 현재 위치" : opts.base.label) : null,
    순위_기준: "물때 점수 − 걸리는 시간(분) ÷ 3 (코드가 계산)",
    어종_정보: {
      시즌: species.season,
      요청_기간_제철_여부: opts.seasonFitText,
      서식지: species.habitat,
      채비정보: rigForAi(rig), // 요청 방식·낚시법에 맞는 채비·낚시대만 (lib/fishing-style.ts)
      금어기: opts.closedFitText,
      포획금지체장: species.min_size
        ? {
            기준: `${species.min_size.measure} ${species.min_size.value}${species.min_size.unit} 이하 포획 금지`,
            참고: species.min_size.note,
          }
        : null,
      특별주의: species.special_note ?? null,
    },
    [kind === "harbor" ? "추천출항지" : "추천장소"]: harbors.map((h, i) => {
      const travel = getTravel(h.distanceKm, h.drive);
      const t = h.tideDay;
      return {
        rank: i + 1,
        [kind === "harbor" ? "출항지" : "장소"]: h.name,
        ...(kind === "harbor" ? { 지역: h.region, 바다: h.sea } : { 장소_종류: "바다낚시지수 갯바위 예보 지점 (연안 후보)" }),
        이동: travel
          ? {
              직선거리_km: h.distanceKm,
              걸리는_시간_분: travel.minutes,
              추정: travel.estimated,
              ...(kind === "shore" ? { 섬이라_여객선_필요: h.drive?.status === "island" } : {}),
            }
          : null,
        이동_조건_초과: h.overLimit,
        추천_날짜: `${h.date} ${formatDateKeyShort(h.date)}`,
        물때_점수: h.tideScore,
        물때_점수_이유: h.tideReason,
        조석: t
          ? {
              물때: `${mulddaeLabel(t.mulddae)} (음력 ${t.lunarDate}, ${t.mulddaeStyle} 셈법)`,
              조차_cm: t.rangeCm,
              물살: t.strength,
              조차가_원래_작은_바다: t.smallRange,
              만조_시각: t.highs.map((x) => x.time),
              간조_시각: t.lows.map((x) => x.time),
            }
          : null,
      };
    }),
  };
}

/** AI 실패 시 기본 문구: 물때 점수 이유 + rig.tip + 만조·간조 시각 + 방류 기준 (지어낸 내용 없이 데이터만) */
function fallbackHarborText(species: Species, kind: PlaceKind, h: HarborPick): { reason: string; strategy: string } {
  const t = h.tideDay;
  const travel = getTravel(h.distanceKm, h.drive);
  const reason = [
    kind === "harbor"
      ? "낚시지수가 없어 시즌과 물때로 추천했어요."
      : `낚시지수가 없어 바다낚시지수 갯바위 예보 지점 위치를 연안 후보로 골랐어요. 이곳의 ${species.name_ko} 조황은 확인되지 않았으니 현지 정보를 꼭 확인해 주세요.`,
    `${formatDateKeyShort(h.date)}: ${h.tideReason}.`,
    travel ? `출발지에서 ${travel.estimated ? "약 " : ""}${formatDuration(travel.minutes)} 걸려요.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const times = (xs: { time: string }[]) => xs.map((x) => x.time).join("·") || "-";
  const strategy = [
    species.rig.tip.replace(/\.?$/, "."),
    t ? `이날 만조는 ${times(t.highs)}, 간조는 ${times(t.lows)}이에요. 물이 바뀌기 전후 시간대를 노려 보세요.` : "",
    species.min_size
      ? `${species.min_size.measure} ${species.min_size.value}${species.min_size.unit} 이하는 방류해야 해요.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { reason, strategy };
}

// ── 낚시지수가 없는 바다 어종: 출항지(선상) 또는 연안 후보(갯바위·방파제) + 시즌 + 물때로 추천 ─────

/** 장소 후보 (추천 날짜를 정하기 전) */
type HarborCandidate = Omit<HarborPick, "date" | "tideDay" | "tideScore" | "tideReason">;
type PlaceSource = { name: string; region: string; sea: string; lat: number; lng: number };

/**
 * 지수가 없으니 포인트를 억지로 고르지 않고, 정해진 장소 목록에서 (AI 없이 코드만)
 *  - harbor: harbors.json에서 이 어종을 출조하는 출항지 (선상)
 *  - shore: 바다낚시지수 "갯바위" 예보 지점 위치 (먼바다 지점 제외) — 갯바위·방파제 요청
 *  ① 이동 조건(거리·시간)에 맞는 장소 (가까운 순 최대 5곳)
 *  ② 7일 중 금어기가 아니고 제철인 날짜
 *  ③ 장소마다 날짜별 물때 점수(lib/tide-score.ts: 어종 특성 × 그날 물살·물때) → 가장 좋은 날
 *  ④ 장소 점수 = 물때 점수 − 걸리는 시간(분) ÷ 3 → 상위 3곳 (장소 + 추천 날짜)
 *  ⑤ Claude가 정해진 장소·날짜에 대해 "추천 이유 + 상황별 공략법"만 작성 (실패하면 기본 문구)
 *  ⑥ 최종 검사: 카드 방식(출항지 = 선상, 연안 후보 = 갯바위)이 요청과 다르면 빼고 로그
 */
async function recommendPlaces(
  species: Species,
  kind: PlaceKind,
  list: PlaceSource[],
  opts: {
    dates: string[]; // 요청 날짜 전체 (금어기 판정용)
    openDates: string[]; // 금어기가 아닌 날짜
    base: UserLocation | null;
    limits: TravelLimits;
    notices: string[];
    style: Style;
  },
): Promise<RecommendResponse> {
  const { base, limits, notices, style } = opts;
  const speciesName = species.name_ko;
  const shoreType: FishingTypePref = style.fishingType === "방파제" ? "방파제" : "갯바위";
  const placeType: FishingTypePref = kind === "harbor" ? "선상" : shoreType;

  // ⑥ 최종 검사 (먼저 확인 — 이 종류의 카드가 요청 방식에 맞지 않으면 만들지 않음)
  const cardMethod: FishingMethod = kind === "harbor" ? "선상" : "갯바위";
  if (!gubunsOf(style.fishingType).includes(cardMethod)) {
    console.warn(`[spots/recommend] 최종 검사: 요청(${style.fishingType})과 다른 ${kind} 카드를 만들지 않았어요 — ${speciesName}`);
    return { status: "nodata", message: noStyleMessage(species, style.fishingType) };
  }

  if (list.length === 0) {
    return {
      status: "nodata",
      message:
        kind === "harbor"
          ? `${withTopic(speciesName)} 낚시지수 예보가 없고, 앱의 출항지 목록에도 출조 정보가 없어 추천할 수 없어요.`
          : `${withTopic(speciesName)} 낚시지수 예보가 없고, 연안 후보로 쓸 바다낚시지수 갯바위 지점도 없어 이 조건으로 추천할 연안 포인트 데이터가 없어요.`,
    };
  }

  // ① 장소 후보 (이동 조건)
  let candidates: HarborCandidate[];
  if (!base) {
    if (kind === "shore") {
      // 연안 후보는 출발 위치 근처에서만 고름 (전국 지점 전부의 조석을 부르면 너무 느림)
      return {
        status: "nodata",
        message: `${withTopic(speciesName)} 낚시지수가 없어 연안 후보를 출발 위치 근처에서 골라요. "진도 근처"처럼 지역을 함께 말해 주세요.`,
      };
    }
    candidates = list.map((h) => ({ ...h, distanceKm: null, drive: null, overLimit: null }));
    notices.push(`위치를 정하지 않아 ${speciesName} 출조 출항지 전체에서 물때가 좋은 곳을 골랐어요.`);
  } else {
    const near = list
      .map((h) => ({ h, km: haversineKm(base, h) }))
      .sort((a, b) => a.km - b.km)
      .slice(0, HARBOR_CANDIDATES);
    const targets: DriveTarget[] = near.map(({ h }) =>
      kind === "harbor"
        ? { name: h.name, lat: h.lat, lng: h.lng, kind: "harbor" as const }
        : getDriveTarget({ pointName: h.name, lat: h.lat, lng: h.lng, method: "갯바위" }, null),
    );
    const drives = await getDriveInfos(createDriveSession(base), targets);
    // 걸리는 시간 순 (갈 방법을 모르면 뒤로, 그 안에서는 직선거리 순)
    const minutes = (h: { distanceKm: number; drive: DriveInfo }) =>
      getTravel(h.distanceKm, h.drive)?.minutes ?? Infinity;
    const sorted = near
      .map(({ h, km }, i) => ({ ...h, distanceKm: Math.round(km), drive: drives[i] }))
      .sort((a, b) => minutes(a) - minutes(b) || a.distanceKm - b.distanceKm);
    const within = sorted.filter((h) => meetsLimits(getTravel(h.distanceKm, h.drive), limits));
    if (within.length === 0) {
      if (kind === "shore") {
        // 연안은 조건 밖 장소로 바꾸거나 선상으로 대체하지 않고 정직하게 "없음"
        return {
          status: "nodata",
          message: `${formatLimit(limits)}로 갈 수 있는 곳에는 이 조건(${describeStyle(shoreType, style.technique)} · ${speciesName})으로 추천할 연안 포인트 데이터가 없어요. 이동 조건을 늘려서 다시 물어봐 주세요.`,
        };
      }
      notices.push(`${formatLimit(limits)}로 갈 수 있는 ${speciesName} 출조 출항지가 없어요. 가장 가까운 곳을 보여 드려요.`);
    }
    candidates = (within.length > 0 ? within : sorted.slice(0, 1)).map((h) => ({
      ...h,
      overLimit: describeOverLimit(h, limits),
    }));
    const driveMsg = driveNotice(candidates);
    if (driveMsg) notices.push(driveMsg.replace("포인트", kind === "harbor" ? "출항지" : "장소"));
  }

  // ② 날짜 후보: 금어기가 아닌 날 중 제철인 날 (하나도 없으면 금어기가 아닌 날 전부 + 안내)
  const inSeason = opts.openDates.filter((d) => species.season_months.includes(Number(d.slice(5, 7))));
  const dayOptions = inSeason.length > 0 ? inSeason : opts.openDates;
  if (inSeason.length === 0) {
    notices.push(`요청 기간은 ${speciesName} 제철이 아니라 조과가 낮을 수 있어요. 물때만 보고 날짜를 골랐어요.`);
  } else if (inSeason.length < opts.openDates.length) {
    const offSeason = opts.openDates.filter((d) => !inSeason.includes(d)).map(formatDateKeyShort);
    notices.push(`${offSeason.join(", ")}은(는) ${speciesName} 제철이 아니라 날짜 후보에서 뺐어요.`);
  }

  // ③ 장소마다 날짜별 물때 점수 → 가장 좋은 날 (점수가 같으면 이른 날)
  const tides = await Promise.all(candidates.map((h) => getTideDays(h, dayOptions)));
  if (tides.every((t) => t.size === 0)) {
    notices.push("조석예보를 불러오지 못해 날짜는 시즌 기준으로 골랐어요.");
  }
  const scored = candidates.map((h, i) => {
    const days = dayOptions.map((date) => {
      const tideDay = tides[i].get(date) ?? null;
      const s = tideDay ? scoreTideDay(species.id, speciesName, tideDay) : null;
      return {
        date,
        tideDay,
        tideScore: s?.score ?? null,
        tideReason: s?.reason ?? "조석 정보를 불러오지 못해 물때 점수 없이 골랐어요",
      };
    });
    const best = days.reduce((a, b) => ((b.tideScore ?? -1) > (a.tideScore ?? -1) ? b : a));
    // ④ 장소 점수: 물때 점수 − 걸리는 시간 ÷ 3 (위치를 모르면 물때 점수만)
    const travel = base ? getTravel(h.distanceKm, h.drive) : null;
    const penalty = base ? (travel?.minutes ?? 24 * 60) / TRAVEL_MINUTES_PER_POINT : 0;
    return { harbor: { ...h, ...best }, total: (best.tideScore ?? TIDE_SCORE_BASE) - penalty };
  });
  const top: HarborPick[] = scored
    .sort((a, b) => b.total - a.total)
    .slice(0, HARBOR_PICKS)
    .map((x) => x.harbor);

  // ⑤ AI 설명 (추천 이유 + 상황별 공략법). 실패하면 rig.tip + 만조·간조 시각으로 만든 기본 문구
  const rig = filterRig(species, placeType, style.technique);
  const seasonFit = getPeakSeasonFit(species, opts.openDates);
  const closedFit = getClosedSeasonFit(species, opts.dates);
  let explained = new Map<number, ExplainItem>();
  try {
    explained = await requestExplanations(
      placeExplainSystem(kind),
      harborExplainInput(species, kind, rig, top, {
        base,
        seasonFitText: seasonFit.text,
        closedFitText: closedFit.text,
        style,
      }),
      top.length,
    );
  } catch (error) {
    console.error("[spots/recommend] 출항지·연안 후보 AI 설명 실패:", error);
  }

  if (kind === "shore") {
    notices.unshift(
      `${speciesName} 낚시지수가 없어 바다낚시지수 갯바위 예보 지점 위치를 연안 후보로 골랐어요. 이곳의 ${speciesName} 조황은 확인되지 않았으니 출조 전 현지 정보를 확인해 주세요.`,
    );
  }

  return {
    status: "harbors",
    placeKind: kind,
    speciesName,
    seasonText: species.season,
    seasonFit,
    closedFit,
    styleLabel: describeStyle(placeType, style.technique),
    rig: { method: rig.method.join(", "), bait: rig.bait.join(", "), rod: rig.rod.join(" / ") },
    harbors: top.map((h, i) => {
      const ai = explained.get(i + 1);
      const text = ai?.reason && ai.strategy ? ai : fallbackHarborText(species, kind, h);
      return { rank: i + 1, ...h, reason: text.reason, strategy: text.strategy };
    }),
    notices,
    aiFailed: top.some((_, i) => !explained.get(i + 1)?.reason),
  };
}

function pickHarbor(h: (typeof HARBORS)[number]): PlaceSource {
  return { name: h.name, region: h.region, sea: h.sea, lat: h.lat, lng: h.lng };
}

/** 연안 후보: 바다낚시지수 "갯바위" 예보 지점 위치 (먼바다 지점 제외, 이름이 같은 줄은 하나로) */
async function shorePlaces(): Promise<PlaceSource[] | null> {
  let slots: IndexSlot[];
  try {
    slots = await getFishingIndex("갯바위");
  } catch (error) {
    console.error("[spots/recommend] 연안 후보(갯바위 지점) 불러오기 실패:", error);
    return null;
  }
  const byName = new Map<string, PlaceSource>();
  for (const s of slots) {
    if (isOffshorePoint(s.pointName) || byName.has(s.pointName)) continue;
    byName.set(s.pointName, { name: s.pointName, region: "", sea: "", lat: s.lat, lng: s.lng });
  }
  return [...byName.values()];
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
  const style = readStyle(req);
  const { fishingType, technique } = style;
  const shore = isShoreRequest(fishingType);

  // ⓪ 민물 어종 (문장 이해 단계에서 먼저 안내하지만, 이 API를 바로 불렀을 때를 대비)
  if (species && isFreshwater(species)) {
    return reply({ status: "nodata", message: `포인트 추천은 바다낚시만 지원해요. ${withTopic(speciesName)} 민물 어종이에요.` });
  }

  const allowedDates = getKstDateKeys(7);
  let dates = (Array.isArray(req.dates) ? req.dates : []).filter((d) => allowedDates.includes(d));
  if (dates.length === 0) dates = allowedDates;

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

    // 요청한 방식(선상 / 갯바위·방파제)으로 낚을 채비가 species.json에 없으면 → 다른 방식으로 바꾸지 않고 안내
    if (fishingType !== "상관없음" && !speciesFits(species, fishingType, "상관없음")) {
      return reply({ status: "nodata", message: noStyleMessage(species, fishingType) });
    }
    // 낚시법(루어·찌·원투)에 맞는 채비가 없으면: 추천은 하되 공략법에서 채비 이름을 빼고 안내
    if (technique !== "상관없음" && !speciesFits(species, fishingType, technique)) {
      notices.push(
        `species.json의 ${speciesName} 채비 정보에는 ${technique} 방법이 없어요. 공략법은 채비 이름 없이 물때·시간대 위주로 안내해요.`,
      );
    }

    // 낚시지수가 없는 바다 어종 → 지수 API 없이 장소·시즌·물때로 안내하고 끝
    //  · 갯바위·방파제 요청 → 바다낚시지수 갯바위 지점 위치를 연안 후보로 (선상 출항지로 바꾸지 않음)
    //  · 선상 요청 → 출항지 / 상관없음 → 출항지가 있고 선상 채비가 있으면 출항지, 아니면 연안 후보
    if (!hasFishingIndex(species.id)) {
      const harborList = HARBORS.filter((h) => h.species.includes(species.id)).map(pickHarbor);
      const placeOpts = { dates, openDates, base, limits, notices, style };
      const useShore =
        shore ||
        (fishingType === "상관없음" &&
          (harborList.length === 0 || !speciesFits(species, "선상", "상관없음")) &&
          speciesFits(species, "갯바위", "상관없음"));
      if (!useShore) return reply(await recommendPlaces(species, "harbor", harborList, placeOpts));
      const places = await shorePlaces();
      if (!places) {
        return reply({
          status: "nodata",
          message: "연안 후보 위치(바다낚시지수 갯바위 지점)를 불러오지 못해 이 조건으로 추천할 연안 포인트 데이터가 없어요. 잠시 후 다시 시도해 주세요.",
        });
      }
      return reply(await recommendPlaces(species, "shore", places, placeOpts));
    }
  }

  // ② 바다낚시지수 가져오기 (갯바위·방파제 → 갯바위만, 선상 → 선상만, 상관없음 → 둘 다)
  //    둘 다면 두 번 — API가 동시 요청에 약해서 차례로
  const gubuns = gubunsOf(fishingType);
  const slots: IndexSlot[] = [];
  const failedMethods: FishingMethod[] = [];
  let lastError: unknown;
  for (const m of gubuns) {
    try {
      slots.push(...(await getFishingIndex(m)));
    } catch (error) {
      failedMethods.push(m);
      lastError = error;
    }
  }
  if (failedMethods.length === gubuns.length) {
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
  // (API 어종명 → 앱 어종은 매칭표 lib/api-species-map.ts로 연결. "기타어종"·"-" 줄은 쓰지 않음)
  //  - 갯바위·방파제 요청이면 먼바다 지점(배로만 가는 곳)은 빼기
  //  - 그 줄의 방식(선상/갯바위)으로 그 어종을 낚을 채비가 species.json에 있어야 함
  //  - 아무 어종이면 요청한 낚시법(루어 등)에 맞는 채비가 있는 어종만 (lib/fishing-style.ts)
  const slotFits = (sp: Species, s: IndexSlot, tech: TechniquePref) =>
    !(shore && isOffshorePoint(s.pointName)) && speciesFits(sp, cardType(s.method, fishingType), tech);
  const match: FishMatcher = species
    ? (s) => (speciesIdOfApiFish(s.fishName) === species.id && slotFits(species, s, "상관없음") ? species : null)
    : (s) => {
        // 아무 어종: 매칭되는 어종 중 요청 방식·낚시법에 맞는 어종 (그날 금어기인 어종은 제외)
        const sp = speciesOfFish(s.fishName);
        return sp && !isRedClosed(sp, s.date) && slotFits(sp, s, technique) ? sp : null;
      };

  // 이 기간에 데이터가 아예 없으면 (이동 조건과 상관없이) 안내
  const ctx: SearchContext = {
    slots,
    dates: openDates,
    timeOfDay: req.timeOfDay,
    base,
    session: base ? createDriveSession(base) : null,
  };
  const styleText = describeStyle(fishingType, technique);
  const hasData =
    rankSpots({ slots, match, dates: openDates, timeOfDay: req.timeOfDay, location: null, limit: 1 })
      .spots.length > 0;
  if (!hasData) {
    return reply({
      status: "nodata",
      message: species
        ? `이 기간에는 ${speciesName} 낚시지수 예보가 있는 ${shore ? "갯바위·방파제 " : fishingType === "선상" ? "선상 " : ""}포인트가 없어요. 기간을 바꿔서 다시 물어봐 주세요.`
        : `이 기간에는 ${styleText ? `${styleText}로 낚을 수 있는 어종의 ` : ""}낚시지수 예보가 있는 포인트가 없어요. 기간이나 낚시 방식을 바꿔서 다시 물어봐 주세요.`,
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
  if (!species && styleText) {
    notices.push(`${styleText}로 낚을 수 있는 어종(species.json 채비 기준)만 후보로 골랐어요.`);
  }
  const explainOpts: ExplainOpts = { speciesLabel: speciesName, base, limits, style };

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
    const nearestSpot = await findNearest(ctx, match);
    const nearest = nearestSpot ? (await attachTide([nearestSpot]))[0] : null;
    // 대안 B: 조건 안에서 지수가 좋은 다른 어종 (한 어종을 찾았을 때만, 요청 방식·낚시법에 맞는 어종만)
    const others = species
      ? (
          await findSpots(
            ctx,
            (s) => {
              const sp = speciesOfFish(s.fishName);
              return sp && sp.id !== species.id && !isRedClosed(sp, s.date) && slotFits(sp, s, technique) ? sp : null;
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

    // ⑥ 최종 검사 (대안 A·B도 요청 방식과 같아야 함)
    const nearestCards = keepRequestedStyle(
      nearest ? [toRecommended(nearest, 0, explained, describeOverLimit(nearest, limits))] : [],
      fishingType,
      "대안 A",
    );
    const otherCards = keepRequestedStyle(others, fishingType, "대안 B");

    return reply({
      status: "none_within",
      speciesName,
      message: `${originName}에서 ${limitPhrase} 안에 갈 수 있는 곳 중 ${species ? `${speciesName} ` : ""}낚시지수 예보가 있는 ${shore ? "갯바위·방파제 " : fishingType === "선상" ? "선상 " : ""}포인트가 없어요.`,
      limitText,
      nearest: nearestCards[0] ?? null,
      otherFish: otherCards.map((s): AltFish => {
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
      retryLimits:
        nearestCards.length > 0 && nearestTravel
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

  // ⑤ 그날 조석(만조·간조·물때·물살) 붙이기 → AI 설명 (실패해도 데이터는 그대로 보여줌)
  const tided = await attachTide(found);
  const { explained, aiFailed } = await tryExplain(tided, explainOpts);

  // ⑥ 최종 검사: 응답 직전에 카드 방식이 요청과 다르면 빼고(로그) 순위를 다시 매김
  const spots = keepRequestedStyle(
    tided.map((s, i) => toRecommended(s, i, explained, null)),
    fishingType,
    "추천 카드",
  ).map((s, i) => ({ ...s, rank: i + 1 }));
  if (spots.length === 0) {
    return reply({
      status: "nodata",
      message: `요청한 낚시 방식(${styleText || fishingType})에 맞는 ${species ? `${speciesName} ` : ""}포인트를 찾지 못했어요.`,
    });
  }

  return reply({
    status: "ok",
    speciesName,
    anySpecies,
    spots,
    notices,
    seasonNotice,
    aiFailed,
  });
}
