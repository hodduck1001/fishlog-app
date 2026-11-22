"use client";
// ↑ 이 파일은 브라우저에서 실행됩니다. (버튼 클릭, 사진 선택 같은 상호작용 담당)
// 흐름: 사진 선택 → 1024px로 줄이기 → 미리보기 → "분석하기" → /api/identify 호출 → 결과 표시

import { useState } from "react";
import { resizeImage, type ResizedImage } from "@/lib/resize-image";
import { getSpeciesById } from "@/lib/species";
import { getTodayMMDD } from "@/lib/season";
import type { IdentifyError, IdentifyResult } from "@/lib/identify-types";
import SpeciesCard from "./species-card";

/** 1순위 확신도가 이 값보다 낮으면 사용자가 직접 고르게 함 */
const CONFIDENCE_THRESHOLD = 0.6;

type Status = "idle" | "resizing" | "ready" | "loading" | "done" | "error";

export default function IdentifyClient() {
  const [status, setStatus] = useState<Status>("idle");
  const [image, setImage] = useState<ResizedImage | null>(null);
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [today, setToday] = useState<string>("");

  // ── 사진을 골랐을 때 ──
  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // 같은 사진을 다시 골라도 동작하도록 초기화
    if (!file) return;

    setResult(null);
    setSelectedId(null);
    setErrorMessage(null);
    setStatus("resizing");
    try {
      setImage(await resizeImage(file));
      setStatus("ready");
    } catch {
      setImage(null);
      setErrorMessage("사진을 불러오지 못했어요. 다른 사진을 골라 주세요.");
      setStatus("error");
    }
  }

  // ── "분석하기" 버튼을 눌렀을 때 ──
  async function handleAnalyze() {
    if (!image) return;
    setStatus("loading");
    setErrorMessage(null);
    setResult(null);
    setSelectedId(null);

    try {
      const res = await fetch("/api/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: image.base64 }),
      });
      const data: IdentifyResult | IdentifyError = await res.json();

      if (!res.ok || "error" in data) {
        throw new Error("error" in data ? data.error : undefined);
      }

      setResult(data);
      setToday(getTodayMMDD()); // 금어기 계산용 "오늘 날짜"
      const top = data.candidates[0];
      // 확신도가 충분히 높으면 1순위를 바로 선택, 아니면 사용자가 고르게 둠
      if (data.is_fish && top && top.confidence >= CONFIDENCE_THRESHOLD) {
        setSelectedId(top.id);
      }
      setStatus("done");
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : "분석 중 문제가 생겼어요. 인터넷 연결을 확인하고 다시 시도해 주세요.",
      );
      setStatus("error");
    }
  }

  const isBusy = status === "resizing" || status === "loading";
  const top = result?.candidates[0];
  const isLowConfidence = !!top && top.confidence < CONFIDENCE_THRESHOLD;
  const selectedSpecies = selectedId ? getSpeciesById(selectedId) : undefined;

  return (
    <div className="mt-5 flex flex-col gap-4">
      {/* ── 1. 사진 고르기 ── */}
      <div className="grid grid-cols-2 gap-2">
        {/* capture="environment" → 휴대폰에서 후면 카메라가 바로 열림 */}
        <label className="flex h-12 cursor-pointer items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700">
          📷 카메라로 찍기
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
            disabled={isBusy}
          />
        </label>
        <label className="flex h-12 cursor-pointer items-center justify-center rounded-xl border border-sky-600 bg-white font-semibold text-sky-700 active:bg-sky-50">
          🖼️ 앨범에서 고르기
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
            disabled={isBusy}
          />
        </label>
      </div>

      {/* ── 2. 미리보기 ── */}
      {status === "resizing" && (
        <p className="text-center text-sm text-slate-500">사진을 준비하는 중…</p>
      )}
      {image && (
        <div className="overflow-hidden rounded-xl bg-white shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element -- 브라우저에서 만든 data URL이라 일반 img 사용 */}
          <img
            src={image.dataUrl}
            alt="올린 사진 미리보기"
            className="max-h-80 w-full object-contain"
          />
        </div>
      )}

      {/* ── 3. 분석하기 버튼 ── */}
      {image && (
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={isBusy}
          className="flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 font-bold text-white active:bg-emerald-700 disabled:bg-slate-400"
        >
          {status === "loading" ? (
            <>
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              AI가 살펴보는 중…
            </>
          ) : (
            "🔍 분석하기"
          )}
        </button>
      )}

      {/* ── 4-a. 오류 안내 ── */}
      {status === "error" && errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          😥 {errorMessage}
        </div>
      )}

      {/* ── 4-b. 물고기가 아닐 때 ── */}
      {result && !result.is_fish && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">🐟 물고기를 찾지 못했어요</p>
          <p className="mt-1">
            물고기가 화면 가운데에 크게, 몸 전체가 보이도록 다시 찍어 주세요.
            밝은 곳에서 찍으면 더 정확해요.
          </p>
        </div>
      )}

      {/* ── 4-c. 판별 결과 ── */}
      {result && result.is_fish && top && (
        <section className="flex flex-col gap-3">
          <span className="self-start rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">
            🤖 AI가 판별한 결과이며 틀릴 수 있어요
          </span>

          {isLowConfidence ? (
            // 확신도가 낮으면 후보 버튼 보여주고 직접 고르게 함
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <p className="font-semibold">후보 중에서 골라주세요</p>
              <p className="mt-1 text-xs text-slate-500">
                AI가 확신하기 어려운 사진이에요. 목록에 없는 어종일 수도 있어요.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {result.candidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`rounded-lg border p-3 text-left ${
                      selectedId === c.id
                        ? "border-sky-600 bg-sky-50"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <span className="font-semibold">{c.name_ko}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      가능성 {Math.round(c.confidence * 100)}%
                    </span>
                    <p className="mt-1 text-xs text-slate-600">{c.reason}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-white p-4 text-sm shadow-sm">
              <p>
                AI 판별:{" "}
                <span className="font-bold">{top.name_ko}</span>{" "}
                <span className="text-slate-500">
                  (확신도 {Math.round(top.confidence * 100)}%)
                </span>
              </p>
              <p className="mt-1 text-slate-600">{top.reason}</p>
            </div>
          )}

          {selectedSpecies && (
            <SpeciesCard species={selectedSpecies} today={today} />
          )}
        </section>
      )}
    </div>
  );
}
