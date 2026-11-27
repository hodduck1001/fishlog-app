"use client";
// ↑ 이 파일은 브라우저에서 실행됩니다. (버튼 클릭, 사진 선택 같은 상호작용 담당)
// 흐름: 사진 선택 → 1024px로 줄이기 → 미리보기 → "분석하기" → /api/identify 호출 → 결과 표시
// 사진 버튼·후보 선택 UI·서버 호출 함수는 기능 3(/log/new)과 함께 쓰는 공용 부품입니다.

import { useState } from "react";
import { resizeImage, type ResizedImage } from "@/lib/resize-image";
import { getSpeciesById } from "@/lib/species";
import { getTodayMMDD } from "@/lib/season";
import { autoSelectId, requestIdentify } from "@/lib/identify-api";
import type { IdentifyResult } from "@/lib/identify-types";
import PhotoPicker from "@/components/photo-picker";
import CandidatePicker from "@/components/candidate-picker";
import SpeciesCard from "./species-card";

type Status = "idle" | "resizing" | "ready" | "loading" | "done" | "error";

export default function IdentifyClient() {
  const [status, setStatus] = useState<Status>("idle");
  const [image, setImage] = useState<ResizedImage | null>(null);
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [today, setToday] = useState<string>("");

  // ── 사진을 골랐을 때 ──
  async function handlePhoto(file: File) {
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
      const data = await requestIdentify(image.base64);
      setResult(data);
      setToday(getTodayMMDD()); // 금어기 계산용 "오늘 날짜"
      setSelectedId(autoSelectId(data)); // 확신도 높으면 1순위 자동 선택
      setStatus("done");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "분석 중 문제가 생겼어요.");
      setStatus("error");
    }
  }

  const isBusy = status === "resizing" || status === "loading";
  const selectedSpecies = selectedId ? getSpeciesById(selectedId) : undefined;

  return (
    <div className="mt-5 flex flex-col gap-4">
      {/* ── 1. 사진 고르기 ── */}
      <PhotoPicker onSelect={handlePhoto} disabled={isBusy} />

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

      {/* ── 4-b. 판별 결과 (물고기 아님 / 자동 선택 / 후보 고르기) ── */}
      {result && (
        <CandidatePicker
          result={result}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      )}

      {/* ── 5. 어종 정보 카드 ── */}
      {selectedSpecies && <SpeciesCard species={selectedSpecies} today={today} />}
    </div>
  );
}
