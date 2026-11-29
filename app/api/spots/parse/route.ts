// POST /api/spots/parse   body: { turns: ChatTurn[] }
// 1단계: 사용자 문장("광어 잡고 싶은데 이번 주 가까운 포인트")을 Claude가 이해해서
//        { 어종 id, 날짜들, 낚시방식, 시간대, 위치 의도, 이동 조건 } 로 뽑아냄 (tool use).
//  - Claude가 extract_spot_request 도구를 "호출"하면 → 이해 완료 (도구 입력값 = 뽑아낸 정보)
//  - 도구를 호출하지 않고 글로 답하면 → 모호해서 되묻는 메시지
// 어종·날짜는 JSON 스키마의 enum(허용 목록)으로 묶어서 목록 밖의 값이 나올 수 없게 함.
// 이동 조건("한 시간 이내", "30km 안쪽")은 숫자(분, km)로 바꾸고, 없으면 null.
// 민물 어종이면 위치를 묻기 전에 "바다낚시만 지원해요"로 바로 안내.

import Anthropic from "@anthropic-ai/sdk";
import { SPECIES, getSpeciesById } from "@/lib/species";
import { formatDateKeyShort, getKstDateKeys } from "@/lib/date-utils";
import { summarizeRequest } from "@/lib/spots-summary";
import { isFreshwater } from "@/lib/api-species-map";
import { withTopic } from "@/lib/korean";
import {
  ANY_SPECIES,
  type ChatTurn,
  type LocationIntent,
  type MethodPreference,
  type ParseResponse,
  type TimePreference,
} from "@/lib/spots-types";

const MODEL = "claude-sonnet-5-5";
const TOOL_NAME = "extract_spot_request";
const client = new Anthropic();

const METHODS: MethodPreference[] = ["갯바위", "선상", "상관없음"];
const TIMES: TimePreference[] = ["any", "morning", "afternoon", "night"];
const INTENTS: LocationIntent[] = ["nearby", "named_place", "anywhere"];

function buildSystemPrompt(dateKeys: string[]): string {
  const speciesList = SPECIES.map(
    (s) =>
      `- ${s.id}: ${s.name_ko}${s.aliases.length ? ` (${s.aliases.join(", ")})` : ""} [${s.category}]`,
  ).join("\n");
  const dateList = dateKeys.map((d) => `${d} ${formatDateKeyShort(d)}`).join("\n");

  return `당신은 낚시 앱 "피쉬로그"의 포인트 추천 요청을 이해하는 도우미입니다.
사용자의 말에서 아래 항목을 파악해 ${TOOL_NAME} 도구를 호출하세요.

[파악할 항목]
- species_id: 아래 어종 목록의 id 중 하나. 광어=넙치, 우럭=조피볼락, 쭈꾸미=주꾸미처럼 다른 이름도 인정.
  사용자가 말한 이름이 어떤 어종의 이름(콜론 뒤 첫 이름)과 정확히 같으면, 다른 어종의 괄호 속 다른 이름보다 그 어종을 우선하세요.
  "아무 어종이나", "아무거나", "뭐든", "어종 상관없이"처럼 어종을 정하지 않겠다고 분명히 말하면 "${ANY_SPECIES}".
- dates: 아래 "예보 가능한 날짜" 중 해당하는 날짜들.
  "이번 주"는 오늘부터 이번 주 일요일까지, "주말"은 토·일, "내일"·"모레"는 해당 날짜.
  날짜 언급이 없으면 예보 가능한 날짜 전체.
- method: 배낚시면 "선상", 갯바위·방파제·연안·워킹이면 "갯바위", 언급 없으면 "상관없음".
- time_of_day: 밤낚시면 "night", 아침·오전이면 "morning", 오후면 "afternoon", 언급 없으면 "any".
- location_intent: "가까운 곳/근처/내 주변"이나 위치 언급이 없으면 "nearby",
  특정 지명("태안", "여수 근처", "강릉에서")을 말하면 "named_place", "어디든/전국"이면 "anywhere".
  이동 시간·거리 조건이 있으면 "anywhere"가 될 수 없음 (지명이 없으면 "nearby").
- place_name: named_place일 때 그 지명만 (예: "태안", "강릉"). 아니면 빈 문자열.
- max_travel_minutes: 이동 시간 조건을 분 단위 정수로. 없으면 null.
  예) "한 시간 이내"·"1시간 안쪽" → 60, "30분 거리" → 30, "1시간 반" → 90, "두 시간 안에" → 120,
      "가까운 곳만"·"근처만"처럼 '만'을 붙여 범위를 제한하면 → 60.
  그냥 "가까운 곳", "근처"는 조건이 아니라 가까운 순으로 찾아 달라는 뜻이므로 null.
- max_distance_km: 거리 조건을 km 정수로 ("50km 이내" → 50). 없으면 null.

[되물어야 할 때 — 이때는 도구를 호출하지 말고 짧은 한국어 질문 한두 문장으로 답하세요]
- 어떤 어종인지 알 수 없을 때 (예: "물고기 잡고 싶어") — 단, "아무 어종이나"는 되묻지 말고 "${ANY_SPECIES}"
- 목록에 없는 어종일 때 → 지원하는 어종을 몇 가지 예로 들어 주세요.
- 여러 어종을 한꺼번에 말해서 하나로 정할 수 없을 때 → 하나만 골라 달라고 하세요.
- 낚시와 관계없는 요청 → 이 기능은 어종·기간·장소를 말하면 포인트를 추천해 준다고 안내하세요.
이전 대화에서 되물은 내용에 사용자가 답했다면 앞의 내용과 합쳐서 판단하세요.

[어종 목록]
${speciesList}

[오늘] ${dateKeys[0]} ${formatDateKeyShort(dateKeys[0])}
[예보 가능한 날짜]
${dateList}`;
}

function buildTool(dateKeys: string[]): Anthropic.Beta.BetaTool {
  return {
    name: TOOL_NAME,
    description:
      "사용자의 낚시 포인트 추천 요청에서 어종·날짜·낚시방식·시간대·위치 의도·이동 조건을 뽑아 기록합니다. 요청이 명확할 때만 호출하세요.",
    strict: true, // 스키마에 정확히 맞는 값만 나오게 함
    input_schema: {
      type: "object",
      properties: {
        species_id: { type: "string", enum: [...SPECIES.map((s) => s.id), ANY_SPECIES] },
        dates: { type: "array", items: { type: "string", enum: dateKeys } },
        method: { type: "string", enum: METHODS },
        time_of_day: { type: "string", enum: TIMES },
        location_intent: { type: "string", enum: INTENTS },
        place_name: { type: "string" },
        // 조건이 없으면 null (strict 모드에서 "정수 또는 null")
        max_travel_minutes: { anyOf: [{ type: "integer" }, { type: "null" }] },
        max_distance_km: { anyOf: [{ type: "integer" }, { type: "null" }] },
      },
      required: [
        "species_id",
        "dates",
        "method",
        "time_of_day",
        "location_intent",
        "place_name",
        "max_travel_minutes",
        "max_distance_km",
      ],
      additionalProperties: false,
    },
  };
}

function reply(body: ParseResponse, status = 200) {
  return Response.json(body, { status });
}

/** 정수 조건 값 검사: 범위 안의 정수만, 아니면 null */
function readLimit(value: unknown, min: number, max: number): number | null {
  const n = typeof value === "number" ? Math.round(value) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return reply({ type: "error", message: "서버 설정(API 키)이 아직 안 되어 있어요." }, 500);
  }

  // 대화 기록 받기 (최근 8줄, 한 줄 300자까지만)
  let turns: ChatTurn[];
  try {
    const body = await request.json();
    turns = (Array.isArray(body?.turns) ? body.turns : [])
      .filter((t: ChatTurn) => (t?.role === "user" || t?.role === "assistant") && typeof t.text === "string")
      .slice(-8)
      .map((t: ChatTurn) => ({ role: t.role, text: t.text.slice(0, 300) }));
  } catch {
    return reply({ type: "error", message: "요청 형식이 올바르지 않아요." }, 400);
  }
  while (turns.length > 0 && turns[0].role !== "user") turns.shift(); // 첫 줄은 사용자여야 함
  if (turns.length === 0 || turns[turns.length - 1].role !== "user") {
    return reply({ type: "error", message: "질문을 입력해 주세요." }, 400);
  }

  const dateKeys = getKstDateKeys(7); // 오늘부터 7일 (바다낚시지수 예보 기간)

  let response;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: buildSystemPrompt(dateKeys),
      tools: [buildTool(dateKeys)],
      tool_choice: { type: "auto" }, // 이 모델은 도구 강제 호출을 지원하지 않음 → 프롬프트로 안내
      messages: turns.map((t) => ({ role: t.role, content: t.text })),
      output_config: { effort: "low" }, // 짧은 추출 작업이라 빠르게
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (error) {
    console.error("[spots/parse] Claude API 오류:", error);
    if (error instanceof Anthropic.RateLimitError) {
      return reply({ type: "error", message: "지금 요청이 많아요. 잠시 후 다시 시도해 주세요." }, 429);
    }
    return reply({ type: "error", message: "AI 서버와 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요." }, 502);
  }

  if (response.stop_reason === "refusal") {
    return reply({ type: "clarify", message: "이 요청은 도와드리기 어려워요. 어종과 기간을 말해 주시면 포인트를 찾아 드릴게요." });
  }

  // ── 도구를 호출했으면: 뽑아낸 값을 한 번 더 검사해서 요청으로 만들기 ──
  const toolUse = response.content.find((b) => b.type === "tool_use" && b.name === TOOL_NAME);
  if (toolUse && toolUse.type === "tool_use") {
    const input = toolUse.input as Record<string, unknown>;
    const anySpecies = input.species_id === ANY_SPECIES;
    const species = anySpecies ? null : getSpeciesById(String(input.species_id));
    if (!anySpecies && !species) {
      return reply({ type: "clarify", message: "어떤 어종을 노리시는지 다시 알려 주세요." });
    }
    // 민물 어종(큰입배스 등): 위치를 묻기 전에 바로 안내 (바다낚시지수·출항지는 바다 전용)
    if (species && isFreshwater(species)) {
      return reply({
        type: "clarify",
        message: `포인트 추천은 바다낚시만 지원해요. ${withTopic(species.name_ko)} 민물 어종이라 저수지·강 포인트는 추천하지 못해요. 감성돔·우럭 같은 바다 어종으로 물어봐 주세요.`,
      });
    }
    const dates = (Array.isArray(input.dates) ? input.dates : [])
      .map(String)
      .filter((d) => dateKeys.includes(d))
      .sort();
    const pick = <T extends string>(value: unknown, allowed: T[], fallback: T): T =>
      allowed.includes(value as T) ? (value as T) : fallback;

    const base = {
      speciesId: species?.id ?? ANY_SPECIES,
      dates: dates.length > 0 ? [...new Set(dates)] : dateKeys,
      method: pick(input.method, METHODS, "상관없음"),
      timeOfDay: pick(input.time_of_day, TIMES, "any"),
      locationIntent: pick(input.location_intent, INTENTS, "nearby"),
      placeName: String(input.place_name ?? "").trim().slice(0, 30),
      maxTravelMinutes: readLimit(input.max_travel_minutes, 10, 24 * 60), // 10분 ~ 24시간
      maxDistanceKm: readLimit(input.max_distance_km, 1, 1000),
    };
    if (base.locationIntent === "named_place" && !base.placeName) base.locationIntent = "nearby";
    // 이동 조건은 출발 위치가 있어야 의미가 있음
    if (base.locationIntent === "anywhere" && (base.maxTravelMinutes || base.maxDistanceKm)) {
      base.locationIntent = "nearby";
    }

    const speciesName = species?.name_ko ?? "아무 어종";
    return reply({ type: "request", request: { ...base, summary: summarizeRequest(base, speciesName) } });
  }

  // ── 도구 없이 글로 답했으면: 되묻는 메시지 ──
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  return reply({
    type: "clarify",
    message: text || "어떤 어종을, 언제, 어디서 낚시하고 싶은지 알려 주세요.",
  });
}
