"use client";
// 포인트 추천 화면 본체 (브라우저에서 실행)
// 흐름: ① 질문 → /api/spots/parse (AI가 어종·날짜·낚시 방식·낚시법·위치의도 추출, 모호하면 되물음)
//          대화 중 "방파제로 바꿔줘"처럼 조건을 고치면 이전 조건(previous)을 같이 보내서 바뀐 항목만 덮어씀
//          [↺ 새로 묻기]를 누르면 대화와 이전 조건을 지우고 처음부터
//       ② 위치 확인: "내 주변"이면 GPS(허락 필요) → 거부하면 지역 직접 입력 → /api/geocode
//                   "태안 근처"처럼 지명을 말했으면 그 지명을 /api/geocode로 좌표 변환
//       ③ /api/spots/recommend → 지도 + 추천 카드 3장
//          이동 조건에 맞는 곳이 없으면 → "없음" 안내 + 대안 + [조건 늘려서 다시 찾기] [다른 어종 추천 보기]

import { useState } from "react";
import {
  ANY_SPECIES,
  type ChatTurn,
  type ParseResponse,
  type RecommendResponse,
  type SpotRequest,
  type UserLocation,
} from "@/lib/spots-types";
import { summarizeRequest } from "@/lib/spots-summary";
import { formatDateKeyShort } from "@/lib/date-utils";
import { formatDuration, formatLimit } from "@/lib/travel";
import AiBadge from "@/components/ai-badge";
import SeasonWarningBox from "@/components/season-warning-box";
import { INDEX_FISH_NAMES } from "@/lib/api-species-map";
import SpotCard, { GradeBadge } from "./spot-card";
import HarborsView from "./harbors-view";
import KakaoMap from "./kakao-map";

// 예시 질문: 바다낚시지수에 실제로 예보가 있는 어종으로 구성 (매칭표: lib/api-species-map.ts)
const EXAMPLES = ["우럭 이번 주 가까운 곳", "주말 감성돔 갯바위", "참돔 내일 선상"];

type Phase = "idle" | "parsing" | "locating" | "need-location" | "recommending";

const PHASE_TEXT: Record<Phase, string> = {
  idle: "",
  parsing: "질문을 이해하는 중…",
  locating: "위치를 확인하는 중… (위치 권한을 물어보면 허용해 주세요)",
  "need-location": "",
  recommending: "바다낚시지수를 조회하고 AI가 공략법을 쓰는 중… (처음엔 30초 이상 걸릴 수 있어요)",
};

/** 브라우저 GPS로 현재 위치 받기 (실패하면 사용자에게 보여줄 문구로 reject) */
function getBrowserLocation(): Promise<UserLocation> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject("이 브라우저에서는 위치를 확인할 수 없어요.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "내 위치",
          source: "gps",
        }),
      (err) =>
        reject(
          err.code === err.PERMISSION_DENIED
            ? "위치 권한이 허용되지 않았어요."
            : "현재 위치를 확인하지 못했어요.",
        ),
      { timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  });
}

/** 지역 이름 → 좌표 (/api/geocode). 실패하면 사용자용 문구로 throw */
async function geocode(query: string): Promise<UserLocation> {
  const res = await fetch(`/api/geocode?${new URLSearchParams({ query })}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "지역을 찾지 못했어요.");
  return { lat: data.lat, lng: data.lng, label: data.label ?? query, source: "search" };
}

export default function SpotsClient() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  const [pending, setPending] = useState<SpotRequest | null>(null); // 위치를 기다리는 요청
  const [myLocation, setMyLocation] = useState<UserLocation | null>(null); // GPS 또는 직접 입력한 "내 위치"
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [manualPlace, setManualPlace] = useState("");

  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [usedLocation, setUsedLocation] = useState<UserLocation | null>(null); // 이번 추천의 기준 위치
  const [lastRequest, setLastRequest] = useState<SpotRequest | null>(null); // 이번 추천의 요청 (다시 찾기용)
  // 이 대화에서 마지막으로 정한 조건 (다음 질문에서 일부만 고치면 이 위에 덮어씀)
  const [prevRequest, setPrevRequest] = useState<SpotRequest | null>(null);

  const busy = phase === "parsing" || phase === "locating" || phase === "recommending";

  // 대화·조건을 모두 지우고 처음부터
  function resetChat() {
    if (busy) return;
    setTurns([]);
    setPrevRequest(null);
    setLastRequest(null);
    setPending(null);
    setResult(null);
    setError(null);
    setLocationMessage(null);
    setPhase("idle");
  }

  // ── ① 질문 보내기 ──
  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;

    const nextTurns: ChatTurn[] = [...turns, { role: "user", text: question }];
    setTurns(nextTurns);
    setInput("");
    setError(null);
    setResult(null);
    setLocationMessage(null);
    setPhase("parsing");

    try {
      const res = await fetch("/api/spots/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // previous: 이 대화에서 이미 정한 조건 (고친 항목만 바뀌고 나머지는 유지)
        body: JSON.stringify({ turns: nextTurns, previous: prevRequest }),
      });
      const data: ParseResponse = await res.json();

      if (data.type === "error") throw new Error(data.message);
      if (data.type === "clarify") {
        // 모호해서 AI가 되물음 → 대화에 추가하고 사용자의 답을 기다림
        setTurns([...nextTurns, { role: "assistant", text: data.message }]);
        setPhase("idle");
        return;
      }
      setTurns([...nextTurns, { role: "assistant", text: `이렇게 이해했어요: ${data.request.summary}` }]);
      setPrevRequest(data.request);
      setPending(data.request);
      await locateAndRecommend(data.request);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "문제가 생겼어요. 다시 시도해 주세요.");
      setPhase("idle");
    }
  }

  // ── ② 위치 정하기 ──
  async function locateAndRecommend(req: SpotRequest) {
    if (req.locationIntent === "anywhere") {
      await recommend(req, myLocation); // 거리는 참고로만 (순위는 지수 기준)
      return;
    }

    if (req.locationIntent === "named_place") {
      setPhase("locating");
      try {
        await recommend(req, await geocode(req.placeName));
      } catch (err) {
        askManualLocation(err instanceof Error ? err.message : "지역을 찾지 못했어요.");
      }
      return;
    }

    // nearby: 이미 아는 내 위치가 있으면 재사용, 없으면 GPS
    if (myLocation) {
      await recommend(req, myLocation);
      return;
    }
    setPhase("locating");
    try {
      const loc = await getBrowserLocation();
      setMyLocation(loc);
      await recommend(req, loc);
    } catch (reason) {
      askManualLocation(typeof reason === "string" ? reason : "현재 위치를 확인하지 못했어요.");
    }
  }

  function askManualLocation(reason: string) {
    setLocationMessage(`${reason} 지역을 직접 입력하면 그 근처로 찾아 드릴게요.`);
    setPhase("need-location");
  }

  // 위치 직접 입력 제출
  async function submitManualLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!pending || !manualPlace.trim()) return;
    setPhase("locating");
    try {
      const loc = await geocode(manualPlace.trim());
      setMyLocation(loc);
      setLocationMessage(null);
      await recommend(pending, loc);
    } catch (err) {
      askManualLocation(err instanceof Error ? err.message : "지역을 찾지 못했어요.");
    }
  }

  // ── ③ 추천 받기 ──
  async function recommend(req: SpotRequest, loc: UserLocation | null) {
    setPhase("recommending");
    try {
      const res = await fetch("/api/spots/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: req, location: loc }),
      });
      const data: RecommendResponse = await res.json();
      setResult(data);
      setUsedLocation(loc);
      setLastRequest(req);
    } catch {
      setResult({ status: "error", message: "인터넷 연결을 확인하고 다시 시도해 주세요." });
    }
    setPending(null);
    setPhase("idle");
  }

  // ── 대안 버튼: 요청을 조금 바꿔서 같은 위치로 다시 추천 (AI 문장 이해 단계는 건너뜀) ──
  async function retry(change: Partial<SpotRequest>, speciesName: string, buttonText: string) {
    if (!lastRequest || busy) return;
    const merged = { ...lastRequest, ...change };
    const next: SpotRequest = { ...merged, summary: summarizeRequest(merged, speciesName) };
    setPrevRequest(next);
    setTurns((prev) => [
      ...prev,
      { role: "user", text: buttonText },
      { role: "assistant", text: `이렇게 이해했어요: ${next.summary}` },
    ]);
    setResult(null);
    setError(null);
    await recommend(next, usedLocation);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── 대화 ── */}
      {turns.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={resetChat}
            disabled={busy}
            className="min-h-9 self-end rounded-md border border-ink-300 bg-surface px-3 text-sm text-ink-600 disabled:opacity-50"
          >
            ↺ 새로 묻기
          </button>
          {turns.map((t, i) => (
            <p
              key={i}
              className={`max-w-[85%] text-sm ${
                t.role === "user"
                  ? "self-end rounded-lg bg-sea-100 px-4 py-2 text-sea-950"
                  : "self-start py-1 text-ink-800"
              }`}
            >
              {t.text}
            </p>
          ))}
        </div>
      )}

      {/* 진행 상태 */}
      {busy && (
        <p className="flex items-center gap-2 text-sm text-ink-600">
          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-sea-600 border-t-transparent" />
          {PHASE_TEXT[phase]}
        </p>
      )}
      {error && (
        <p className="border-l-4 border-danger-500 bg-danger-50 p-3 text-sm text-danger-800">{error}</p>
      )}

      {/* 위치 거부·실패 → 직접 입력 */}
      {phase === "need-location" && (
        <form onSubmit={submitManualLocation} className="flex flex-col gap-2 border-l-4 border-caution-500 bg-caution-50 p-3">
          <p className="text-sm text-caution-900">📍 {locationMessage}</p>
          <div className="flex gap-2">
            <input
              value={manualPlace}
              onChange={(e) => setManualPlace(e.target.value)}
              placeholder="예: 태안, 여수, 부산 기장"
              className="min-w-0 flex-1 rounded-lg border border-ink-300 bg-surface px-3 py-2 text-base"
            />
            <button type="submit" className="shrink-0 rounded-lg border border-sea-500 bg-surface px-4 font-semibold text-sea-800 active:bg-sea-50">
              찾기
            </button>
          </div>
        </form>
      )}

      {/* ── 입력창 + 예시 질문 ── */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={busy}
              onClick={() => ask(ex)}
              className="min-h-9 rounded-md border border-sea-200 bg-surface px-3 text-xs text-sea-800 disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="예: 우럭 잡고 싶은데 이번 주 가까운 포인트 추천해줘"
            className="min-w-0 flex-1 rounded-lg border border-ink-300 bg-surface px-3 py-3 text-base"
            disabled={busy}
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="shrink-0 rounded-lg bg-coral-400 px-4 font-bold text-ink-950 active:bg-coral-500 disabled:bg-ink-200 disabled:text-ink-500"
          >
            보내기
          </button>
        </form>
        <p className="text-xs text-ink-500">
          📊 낚시지수 지원 어종: {INDEX_FISH_NAMES.join(", ")}
          <span className="block">
            그 밖의 바다 어종은 시즌·물때로 출항지(선상) 또는 연안 후보(갯바위·방파제)와 날짜를 추천해요.
          </span>
        </p>
      </div>

      {/* ── 결과 ── */}
      {result && (
        <div className="border-t border-ink-200 pt-5">
          <ResultView
            result={result}
            location={usedLocation}
            busy={busy}
            onRetryLimits={(limits) =>
              result.status === "none_within" &&
              retry(
                limits,
                result.speciesName,
                `🔁 ${formatLimit({ minutes: limits.maxTravelMinutes, km: limits.maxDistanceKm })}로 다시 찾기`,
              )
            }
            onOtherFish={() => retry({ speciesId: ANY_SPECIES }, "아무 어종", "🐟 다른 어종 추천 보기")}
          />
        </div>
      )}

      <div className="flex flex-col gap-1 border-t border-ink-200 pt-4 text-xs text-ink-500">
        <p>출항지·어종 정보는 참고용이며 실제 출조 어종은 선사에 확인하세요</p>
        <p>
          데이터 출처: 국립해양조사원 바다낚시지수 (공공데이터포털) · 조석: 국립해양조사원 조석예보(공공데이터포털) ·
          길찾기: 카카오모빌리티
        </p>
      </div>
    </div>
  );
}

function ResultView({
  result,
  location,
  busy,
  onRetryLimits,
  onOtherFish,
}: {
  result: RecommendResponse;
  location: UserLocation | null;
  busy: boolean;
  onRetryLimits: (limits: { maxTravelMinutes: number | null; maxDistanceKm: number | null }) => void;
  onOtherFish: () => void;
}) {
  if (result.status === "none_within") {
    return (
      <NoneWithinView
        result={result}
        location={location}
        busy={busy}
        onRetryLimits={onRetryLimits}
        onOtherFish={onOtherFish}
      />
    );
  }
  if (result.status === "harbors") {
    return <HarborsView result={result} location={location} />;
  }
  if (result.status === "closed") {
    return (
      <div className="flex flex-col gap-2">
        <SeasonWarningBox warning={result.warning} />
        <p className="text-sm text-ink-600">
          요청한 기간은 {result.speciesName} 금어기라서 포인트를 추천하지 않아요. 금어기가 끝난 뒤에 다시 찾아 주세요.
        </p>
      </div>
    );
  }
  if (result.status === "nodata" || result.status === "error") {
    return (
      <div className="border-l-4 border-caution-500 bg-caution-50 p-4 text-sm text-caution-900">
        {result.status === "nodata" && "🔍 "}
        {result.message}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <AiBadge>AI가 생성한 추천이에요. 출조 전 기상특보와 선사 공지를 꼭 확인하세요</AiBadge>
      <SeasonWarningBox warning={result.seasonNotice} />
      {result.notices.map((n) => (
        <p key={n} className="text-xs text-ink-600">ℹ️ {n}</p>
      ))}
      {result.aiFailed && (
        <p className="text-xs text-ink-600">
          ℹ️ AI 공략법을 불러오지 못해 낚시지수 데이터만 보여 드려요.
        </p>
      )}

      <KakaoMap me={location} spots={result.spots} />

      {result.spots.map((s) => (
        <SpotCard
          key={`${s.method}-${s.pointName}`}
          spot={s}
          origin={location}
          showFish={result.anySpecies}
          featured={s.rank === 1}
        />
      ))}
      <p className="text-xs text-ink-500">
        ※ 순위는{" "}
        {result.spots.some((s) => s.drive?.status === "ok" || s.drive?.status === "island")
          ? "낚시지수와 걸리는 시간으로(지수 한 단계 = 1시간, 섬은 차 + 배 추정)"
          : result.spots.some((s) => s.distanceKm !== null)
            ? "낚시지수와 직선거리로"
            : "낚시지수로"}{" "}
        코드가 계산했고, 설명만 AI가 작성했어요.
      </p>
    </section>
  );
}

/** 이동 조건 안에 맞는 포인트가 없을 때: 정직한 안내 + 대안 A·B + 버튼 2개 */
function NoneWithinView({
  result,
  location,
  busy,
  onRetryLimits,
  onOtherFish,
}: {
  result: Extract<RecommendResponse, { status: "none_within" }>;
  location: UserLocation | null;
  busy: boolean;
  onRetryLimits: (limits: { maxTravelMinutes: number | null; maxDistanceKm: number | null }) => void;
  onOtherFish: () => void;
}) {
  const retry = result.retryLimits;
  return (
    <section className="flex flex-col gap-3">
      <div className="border-l-4 border-caution-500 bg-caution-50 p-4 text-sm text-caution-900">
        🔍 {result.message}
      </div>
      {result.notices.map((n) => (
        <p key={n} className="text-xs text-ink-600">ℹ️ {n}</p>
      ))}

      {/* 버튼 2개 */}
      <div className="flex flex-col gap-2 sm:flex-row">
        {retry && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRetryLimits(retry)}
            className="flex-1 rounded-lg border border-sea-500 bg-surface px-4 py-3 text-sm font-bold text-sea-800 active:bg-sea-50 disabled:opacity-50"
          >
            🔁 {formatLimit({ minutes: retry.maxTravelMinutes, km: retry.maxDistanceKm })}로 늘려서 다시 찾기
          </button>
        )}
        {result.otherFish.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={onOtherFish}
            className="flex-1 rounded-lg border border-sea-600 bg-surface px-4 py-3 text-sm font-bold text-sea-700 disabled:opacity-50"
          >
            🐟 다른 어종 추천 보기
          </button>
        )}
      </div>

      {/* 대안 A */}
      {result.nearest && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-ink-800">
            대안 A · 조건은 넘지만 가장 빨리 갈 수 있는 {result.speciesName} 포인트
          </h3>
          <AiBadge>AI가 생성한 설명이에요. 출조 전 기상특보와 선사 공지를 꼭 확인하세요</AiBadge>
          {result.aiFailed && (
            <p className="text-xs text-ink-600">
              ℹ️ AI 설명을 불러오지 못해 낚시지수 데이터만 보여 드려요.
            </p>
          )}
          <SpotCard spot={result.nearest} origin={location} />
        </div>
      )}

      {/* 대안 B */}
      <div className="flex flex-col gap-2 border-t border-ink-200 pt-4">
        <h3 className="text-sm font-bold text-ink-800">
          대안 B · {result.limitText}로 갈 수 있는 곳에서 지금 지수가 좋은 다른 어종
        </h3>
        {result.otherFish.length === 0 ? (
          <p className="text-sm text-ink-600">이 조건 안에서는 다른 어종도 낚시지수 예보가 없어요.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-ink-200">
            {result.otherFish.map((f) => (
              <li key={`${f.fishName}-${f.pointName}`} className="flex flex-col gap-1 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">🎯 {f.fishName} · {f.pointName}</span>
                  <GradeBadge grade={f.grade} level={f.gradeLevel} size="sm" />
                </div>
                <span className="text-ink-600">
                  {formatDateKeyShort(f.date)} {f.session}
                  {f.travelMinutes !== null &&
                    ` · 차로 ${f.travelEstimated ? "약 " : ""}${formatDuration(f.travelMinutes)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
