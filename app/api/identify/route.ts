// POST /api/identify
// 브라우저가 보낸 사진을 Claude에게 보여주고, species.json 어종 중 어떤 어종인지 JSON으로 받아 돌려주는 서버 코드.
// 사진 속 같은 어종의 마릿수도 대략 세어 돌려줌 (count_estimate·count_confidence → 기록 화면의 마릿수 기본값)
// 이 파일은 "서버에서만" 실행되므로 API 키(process.env.ANTHROPIC_API_KEY)가 브라우저로 새지 않습니다.

import Anthropic from "@anthropic-ai/sdk";
import { SPECIES, getSpeciesById } from "@/lib/species";
import type {
  Candidate,
  IdentifyError,
  IdentifyResult,
} from "@/lib/identify-types";

const MODEL = "claude-sonnet-5-5";
const MAX_IMAGE_BASE64_LENGTH = 5_000_000; // 약 3.7MB. 1024px JPEG는 보통 수백 KB

// ── 1. AI에게 줄 안내문(시스템 프롬프트) ──────────────────────────────
// species.json의 전체 어종 id/이름/구별특징을 목록으로 넣어서, 이 안에서만 고르게 합니다.
const speciesList = SPECIES.map(
  (s) =>
    `- id: ${s.id} | 이름: ${s.name_ko}` +
    (s.aliases.length ? ` (${s.aliases.join(", ")})` : "") +
    ` | 구별특징: ${s.id_features}`,
).join("\n");

const SYSTEM_PROMPT = `당신은 한국의 바다·민물 낚시 어종을 사진으로 판별하는 도우미입니다.
사진 속 생물이 아래 목록의 어떤 어종인지 판별하세요.

[판별 대상 목록 — 반드시 이 안에서만 고르세요]
${speciesList}

[규칙]
- candidates의 id는 반드시 위 목록의 id 중 하나여야 합니다. 목록에 없는 어종을 만들어내지 마세요.
- 가능성이 높은 순서로 최대 3개까지 고르세요.
- confidence는 0~1 사이 숫자입니다. 사진이 흐리거나, 특징이 잘 안 보이거나, 목록에 없는 어종 같으면 낮게 주세요.
- reason은 사진에서 실제로 보이는 특징을 근거로 한국어 한두 문장으로 쓰세요.
- is_fish는 사진에 물고기 또는 오징어·문어 같은 낚시 대상 생물(목록의 대상)이 있으면 true입니다.
  사람, 음식 사진(회·요리 등 원래 모습을 알 수 없는 경우), 풍경, 물건 등이면 false로 하고 candidates는 빈 배열로 두세요.

[마릿수 세기]
- count_estimate: 사진 속에서 1순위 후보와 같은 어종이 몇 마리인지 대략 세세요 (1 이상의 정수).
  아이스박스·바구니·꿰미처럼 여러 마리가 겹쳐 있으면, 서로 겹치거나 머리·꼬리만 보이는 등 일부만 보이는 개체도 한 마리로 고려해서 세세요.
  다른 어종이나 미끼·잘린 살점은 세지 마세요.
- count_confidence: 0~1. 한두 마리가 또렷이 보이면 높게, 많이 겹쳐 있거나 일부가 가려져 정확히 세기 어려우면 낮게(0.5 미만) 주세요.
  확실하지 않으면 낮은 값을 주는 것이 맞습니다.
- is_fish가 false면 count_estimate는 0, count_confidence는 0으로 두세요.`;

// ── 2. 응답 형식(JSON 스키마) ─────────────────────────────────────────
// 스키마를 API에 넘기면 Claude가 반드시 이 모양의 JSON으로만 답합니다.
// id에 enum(허용 목록)을 걸어서 species.json에 있는 id 외에는 나올 수 없게 막습니다.
const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    is_fish: { type: "boolean" },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: SPECIES.map((s) => s.id) },
          name_ko: { type: "string" },
          confidence: { type: "number" },
          reason: { type: "string" },
        },
        required: ["id", "name_ko", "confidence", "reason"],
        additionalProperties: false,
      },
    },
    count_estimate: { type: "integer" }, // 사진 속 같은 어종 마릿수 (대략)
    count_confidence: { type: "number" }, // 0~1
  },
  required: ["is_fish", "candidates", "count_estimate", "count_confidence"],
  additionalProperties: false,
};

// API 클라이언트. 키는 환경변수 ANTHROPIC_API_KEY에서 자동으로 읽습니다.
const client = new Anthropic();

function errorResponse(message: string, status: number) {
  const body: IdentifyError = { error: message };
  return Response.json(body, { status });
}

// ── 3. 요청 처리 ─────────────────────────────────────────────────────
export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return errorResponse("서버 설정(API 키)이 아직 안 되어 있어요.", 500);
  }

  // (1) 브라우저가 보낸 사진 꺼내기: { image: "<base64 JPEG>" }
  let image: unknown;
  try {
    ({ image } = await request.json());
  } catch {
    return errorResponse("요청 형식이 올바르지 않아요.", 400);
  }
  if (typeof image !== "string" || image.length === 0) {
    return errorResponse("사진이 전달되지 않았어요. 다시 올려 주세요.", 400);
  }
  if (image.length > MAX_IMAGE_BASE64_LENGTH) {
    return errorResponse("사진 용량이 너무 커요.", 413);
  }

  // (2) Claude 호출
  let response;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: "image/jpeg", data: image },
            },
            { type: "text", text: "이 사진의 생물을 판별하고, 같은 어종이 몇 마리인지도 세어 주세요." },
          ],
        },
      ],
      output_config: {
        effort: "medium", // 판별 정확도와 응답 속도의 균형
        format: { type: "json_schema", schema: RESPONSE_SCHEMA },
      },
      // 안전 필터가 드물게 요청을 거절하면, 서버가 자동으로 다른 모델로 다시 시도
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (error) {
    console.error("[identify] Claude API 오류:", error);
    if (error instanceof Anthropic.RateLimitError) {
      return errorResponse("지금 요청이 많아요. 잠시 후 다시 시도해 주세요.", 429);
    }
    if (error instanceof Anthropic.BadRequestError) {
      return errorResponse("사진을 처리하지 못했어요. 다른 사진으로 시도해 주세요.", 400);
    }
    if (error instanceof Anthropic.AuthenticationError) {
      return errorResponse("서버 설정(API 키)에 문제가 있어요.", 500);
    }
    return errorResponse("AI 서버와 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.", 502);
  }

  if (response.stop_reason === "refusal") {
    return errorResponse("이 사진은 분석할 수 없어요. 다른 사진으로 시도해 주세요.", 422);
  }

  // (3) 응답에서 JSON 텍스트 꺼내서 해석
  const textBlock = response.content.find((b) => b.type === "text");
  let parsed: IdentifyResult;
  try {
    parsed = JSON.parse(textBlock?.type === "text" ? textBlock.text : "");
  } catch {
    console.error("[identify] JSON 해석 실패:", response.stop_reason);
    return errorResponse("AI 응답을 이해하지 못했어요. 다시 시도해 주세요.", 502);
  }

  // (4) 한 번 더 안전 점검: 목록에 있는 id만 남기고, 이름은 우리 데이터 기준으로 덮어쓰기
  const candidates: Candidate[] = parsed.candidates
    .flatMap((c) => {
      const species = getSpeciesById(c.id);
      if (!species) return [];
      return [
        {
          id: species.id,
          name_ko: species.name_ko,
          confidence: Math.min(1, Math.max(0, Number(c.confidence) || 0)),
          reason: c.reason,
        },
      ];
    })
    .filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i) // 중복 제거
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);

  // 마릿수: 물고기일 때만, 1~999 정수 / 확신도 0~1로 맞춤
  const isFish = parsed.is_fish && candidates.length > 0;
  const rawCount = Math.round(Number(parsed.count_estimate));
  const hasCount = isFish && Number.isFinite(rawCount) && rawCount >= 1;
  const result: IdentifyResult = {
    is_fish: isFish,
    candidates,
    count_estimate: hasCount ? Math.min(999, rawCount) : null,
    count_confidence: hasCount ? Math.min(1, Math.max(0, Number(parsed.count_confidence) || 0)) : null,
  };
  return Response.json(result);
}
