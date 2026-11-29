// POST /api/report  body: { stats: LogStats }
// 일지 화면에서 계산한 "통계 숫자"만 받아 Claude에게 2~3문장 월간 요약을 부탁합니다.
// 사진·메모·위치 같은 개인 기록은 보내지 않습니다.

import Anthropic from "@anthropic-ai/sdk";
import type { CountItem, LogStats } from "@/lib/stats";

const MODEL = "claude-sonnet-5-5";

const SYSTEM_PROMPT = `당신은 낚시 앱 "피쉬로그"의 월간 조과 리포트 작성 도우미입니다.
사용자가 보낸 통계 JSON만 근거로, 이번 달 낚시 활동을 한국어 2~3문장으로 요약하세요.

[규칙]
- 통계에 있는 숫자와 이름만 사용하고, 없는 숫자·어종·장소를 지어내지 마세요.
- 문장 끝은 친근한 해요체("~했어요", "~예요")로 쓰되, 사용자의 행동에 높임 '-시-'를 붙이지 마세요.
  예: "잡았고", "잡았어요", "썼어요" (O) / "잡으셨고", "잡으셨어요", "쓰셨어요" (X)
- 마지막 문장은 다음 출조에 대한 가벼운 응원이나 제안으로 마무리하세요.
- 마크다운, 목록, 이모지 없이 평범한 문장만 쓰세요.
- topRigs는 전체 기간 기준입니다. monthlyTrend는 최근 6개월 월별 마릿수입니다.
- biggestThisMonth는 이번 달 최대어 표시값입니다(길이 "42cm" → 없으면 갈치 크기 "5지" → 없으면 무게). "지"는 갈치 몸통 폭을 손가락 개수로 잰 단위라 cm로 바꾸지 마세요.`;

const client = new Anthropic();

// ── 받은 통계 정리: 모양이 이상하거나 너무 긴 값은 잘라냄 (AI에게 이상한 글이 들어가지 않게) ──
const text = (v: unknown, max = 40) => String(v ?? "").slice(0, max);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const counts = (v: unknown, max: number): CountItem[] =>
  (Array.isArray(v) ? v : [])
    .slice(0, max)
    .map((x) => ({ name: text(x?.name), count: num(x?.count) }));

function sanitizeStats(raw: Partial<LogStats>): LogStats {
  return {
    monthLabel: text(raw.monthLabel, 20),
    totalThisMonth: num(raw.totalThisMonth),
    totalAll: num(raw.totalAll),
    speciesThisMonth: counts(raw.speciesThisMonth, 15),
    topSpeciesThisMonth: raw.topSpeciesThisMonth
      ? counts([raw.topSpeciesThisMonth], 1)[0]
      : null,
    longestThisMonth: raw.longestThisMonth
      ? {
          name: text(raw.longestThisMonth.name),
          length_cm: num(raw.longestThisMonth.length_cm),
        }
      : null,
    biggestThisMonth: raw.biggestThisMonth
      ? { name: text(raw.biggestThisMonth.name), label: text(raw.biggestThisMonth.label, 12) }
      : null,
    topRigs: counts(raw.topRigs, 3),
    monthlyTrend: (Array.isArray(raw.monthlyTrend) ? raw.monthlyTrend : [])
      .slice(0, 12)
      .map((m) => ({ month: text(m?.month, 7), label: text(m?.label, 10), count: num(m?.count) })),
  };
}

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return errorResponse("서버 설정(API 키)이 아직 안 되어 있어요.", 500);
  }

  let stats: LogStats;
  try {
    const body = await request.json();
    stats = sanitizeStats(body?.stats ?? {});
  } catch {
    return errorResponse("요청 형식이 올바르지 않아요.", 400);
  }
  if (stats.totalThisMonth === 0) {
    return errorResponse("이번 달 기록이 없어서 리포트를 만들 수 없어요.", 400);
  }

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `다음 통계로 월간 리포트를 써 주세요.\n${JSON.stringify(stats, null, 2)}`,
        },
      ],
      output_config: { effort: "low" }, // 짧은 요약이라 빠르게
      // 안전 필터가 드물게 거절하면 서버가 자동으로 다른 모델로 다시 시도
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });

    const summary = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    if (response.stop_reason === "refusal" || !summary) {
      return errorResponse("리포트를 만들지 못했어요. 잠시 후 다시 시도해 주세요.", 502);
    }
    return Response.json({ summary });
  } catch (error) {
    console.error("[report] Claude API 오류:", error);
    if (error instanceof Anthropic.RateLimitError) {
      return errorResponse("지금 요청이 많아요. 잠시 후 다시 시도해 주세요.", 429);
    }
    return errorResponse("AI 서버와 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.", 502);
  }
}
