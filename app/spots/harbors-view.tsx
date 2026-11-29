// 낚시지수가 없는 바다 어종의 결과 화면 (억지로 포인트를 고르지 않음)
// 회색 배지 + 제철·금어기·요청 방식에 맞는 채비·낚시대(species.json) + 지도
// + 장소 카드: 선상 → 출항지(harbors.json) / 갯바위·방파제 → 연안 후보(바다낚시지수 갯바위 예보 지점 위치)
//   추천 날짜(물때 점수 1위 날) · 점수 이유 · 조석(만조·간조·물때·물살) · 이동
//   · AI 추천 이유·상황별 공략법 (실패하면 기본 문구)

import { useMemo } from "react";
import type { RecommendResponse, RecommendedHarbor, UserLocation } from "@/lib/spots-types";
import type { ClosedSeasonFit, PeakSeasonFit } from "@/lib/season";
import { formatDateKeyShort } from "@/lib/date-utils";
import { ExplainSections, TravelBox } from "./spot-card";
import AiBadge from "@/components/ai-badge";
import TideBox from "./tide-box";
import KakaoMap, { type MapPlace } from "./kakao-map";

type HarborsResult = Extract<RecommendResponse, { status: "harbors" }>;

const SEASON_STYLE: Record<PeakSeasonFit["status"], string> = {
  in: "text-emerald-700",
  partial: "text-amber-700",
  out: "text-rose-700",
};
const SEASON_ICON: Record<PeakSeasonFit["status"], string> = { in: "✅", partial: "⚠️", out: "⚠️" };

const CLOSED_STYLE: Record<ClosedSeasonFit["level"], string> = {
  none: "text-emerald-700",
  open: "text-emerald-700",
  yellow: "text-amber-700",
  red: "text-rose-700",
};
const CLOSED_ICON: Record<ClosedSeasonFit["level"], string> = { none: "✅", open: "✅", yellow: "⚠️", red: "🚫" };

export default function HarborsView({ result, location }: { result: HarborsResult; location: UserLocation | null }) {
  // 지도용 모양으로 (결과가 바뀔 때만 새로 만들어서 지도가 불필요하게 다시 그려지지 않게)
  const places = useMemo<MapPlace[]>(
    () => result.harbors.map((h) => ({ rank: h.rank, lat: h.lat, lng: h.lng, pointName: h.name })),
    [result.harbors],
  );
  const { seasonFit, closedFit } = result;
  const shore = result.placeKind === "shore";

  return (
    <section className="flex flex-col gap-3">
      <p className="self-start rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700">
        ℹ️ 낚시지수 미제공 어종: 시즌·물때 기반 {shore ? "연안 후보" : "출항지"} 추천
      </p>
      {result.aiFailed ? (
        <p className="rounded-lg bg-slate-100 p-2.5 text-xs text-slate-600">
          ℹ️ AI 설명을 불러오지 못해 채비 팁과 만조·간조 시각으로 만든 기본 안내를 보여 드려요.
        </p>
      ) : (
        <AiBadge>AI가 생성한 내용이에요. 출조 전 기상특보와 선사 공지를 꼭 확인하세요</AiBadge>
      )}

      {/* 시즌·금어기·기본 채비 (species.json, 코드가 판정) */}
      <div className="flex flex-col gap-2.5 rounded-xl bg-white p-4 text-sm shadow-sm">
        <h3 className="font-bold text-slate-800">{result.speciesName} 시즌 정보</h3>
        <div>
          <p className="font-semibold text-slate-700">📅 제철</p>
          <p className="text-slate-800">{result.seasonText}</p>
          <p className={`font-semibold ${SEASON_STYLE[seasonFit.status]}`}>
            {SEASON_ICON[seasonFit.status]} {seasonFit.text}
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-700">🚫 금어기</p>
          <p className={`font-semibold ${CLOSED_STYLE[closedFit.level]}`}>
            {CLOSED_ICON[closedFit.level]} {closedFit.text}
          </p>
          {closedFit.note && <p className="text-xs text-slate-500">※ {closedFit.note}</p>}
        </div>
        {/* 요청 방식(선상 / 갯바위·방파제, 루어 등)에 맞는 채비·낚시대만 (lib/fishing-style.ts가 거름) */}
        <div>
          <p className="font-semibold text-slate-700">
            🎣 {result.styleLabel ? `${result.styleLabel} 채비` : "기본 채비"}
          </p>
          {result.rig.method ? (
            <p className="text-slate-800">
              {result.rig.method}
              {result.rig.bait && ` · 미끼 ${result.rig.bait}`}
            </p>
          ) : (
            <p className="text-slate-600">species.json에 이 방식에 맞는 채비 정보가 없어요.</p>
          )}
          {result.rig.rod && <p className="text-slate-700">낚시대: {result.rig.rod}</p>}
        </div>
      </div>

      {result.notices.map((n) => (
        <p key={n} className="rounded-lg bg-slate-100 p-2.5 text-xs text-slate-600">ℹ️ {n}</p>
      ))}

      <KakaoMap me={location} spots={places} label={shore ? "연안 후보" : "추천 출항지"} />

      {result.harbors.map((h) => (
        <HarborCard key={h.name} harbor={h} origin={location} shore={shore} />
      ))}
      <p className="text-xs text-slate-500">
        ※ 추천 날짜는 어종별 물살 선호와 그날 물때·물살로 매긴 점수가 가장 높은 날이고, {shore ? "장소" : "출항지"}{" "}
        순위는 &apos;물때 점수 − 걸리는 시간&apos;으로 코드가 계산했어요.
        {shore && " 연안 후보는 바다낚시지수 갯바위 예보 지점 위치예요(먼바다 지점은 뺐어요)."}
      </p>
    </section>
  );
}

function HarborCard({
  harbor,
  origin,
  shore,
}: {
  harbor: RecommendedHarbor;
  origin: UserLocation | null;
  shore: boolean; // 연안 후보 카드 (출항지가 아님)
}) {
  return (
    <article className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm">
      {harbor.overLimit && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-sm font-semibold text-rose-800">
          ⚠️ {harbor.overLimit}
        </p>
      )}
      <header className="flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-600 font-bold text-white">
          {harbor.rank}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold">
            {shore ? "🪨" : "⚓"} {harbor.name}
          </h3>
          <p className="text-sm text-slate-600">
            {shore ? "갯바위·방파제 연안 후보 (조황 미확인)" : `${harbor.region} · ${harbor.sea} · 선상 출항지`}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-600">
          낚시지수 없음
        </span>
      </header>

      {/* 추천 날짜 + 점수 이유 (lib/tide-score.ts) */}
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        <p className="font-semibold text-slate-800">
          📅 추천 날짜 {formatDateKeyShort(harbor.date)}
          {harbor.tideScore !== null && (
            <span className="font-normal text-slate-500"> · 물때 점수 {harbor.tideScore}점</span>
          )}
        </p>
        <p className="mt-0.5 text-slate-700">{harbor.tideReason}</p>
      </div>
      {harbor.tideDay && <TideBox tideDay={harbor.tideDay} />}

      {(harbor.distanceKm !== null || harbor.drive) && (
        <TravelBox distanceKm={harbor.distanceKm} drive={harbor.drive} placeName={harbor.name} origin={origin} />
      )}

      {/* AI 설명 (실패하면 서버가 rig.tip + 만조·간조 시각으로 만든 기본 문구) */}
      <ExplainSections reason={harbor.reason} strategy={harbor.strategy} />
    </article>
  );
}
