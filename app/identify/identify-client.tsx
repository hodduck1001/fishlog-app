"use client";
// ↑ 이 파일은 브라우저에서 실행됩니다. (버튼 클릭, 사진 선택 같은 상호작용 담당)
// 흐름: 사진 선택 → 1024px로 줄이기(+ 원본에서 EXIF 촬영 날짜·GPS 읽기) → 미리보기 → "분석하기"
//       → /api/identify 호출 → 결과 표시 → "이 물고기 일지에 기록하기"(사진·어종·AI 결과·EXIF를 /log/new로 넘김)
// 사진 버튼·후보 선택 UI·서버 호출 함수는 기능 3(/log/new)과 함께 쓰는 공용 부품입니다.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { resizeImage, type ResizedImage } from "@/lib/resize-image";
import { getSpeciesById } from "@/lib/species";
import { getTodayMMDD } from "@/lib/season";
import { autoSelectId, countWarning, requestIdentify } from "@/lib/identify-api";
import { readPhotoMeta, type PhotoMeta } from "@/lib/photo-meta";
import { saveHandoff } from "@/lib/catch-handoff";
import type { IdentifyResult } from "@/lib/identify-types";
import PhotoPicker from "@/components/photo-picker";
import CandidatePicker from "@/components/candidate-picker";
import SpeciesCard from "./species-card";

type Status = "idle" | "resizing" | "ready" | "loading" | "done" | "error";

export default function IdentifyClient() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [meta, setMeta] = useState<PhotoMeta | null>(null); // 원본 사진의 EXIF (일지로 넘길 때 사용)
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
    setMeta(null);
    // EXIF는 줄인 사진에 남지 않아서 원본에서 읽음 (줄이기와 동시에)
    const metaPromise = readPhotoMeta(file);
    try {
      setImage(await resizeImage(file));
      setMeta(await metaPromise);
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

  // ── "이 물고기 일지에 기록하기": 사진·확정 어종·AI 결과·EXIF를 맡겨 두고 /log/new로 ──
  // (/log/new는 넘겨받은 값으로 채워서 시작하고, AI 판별을 다시 부르지 않음)
  function handleRecord() {
    if (!image || !result || !selectedId) return;
    const id = saveHandoff({
      photoDataUrl: image.dataUrl,
      speciesId: selectedId,
      aiConfidence: result.candidates.find((c) => c.id === selectedId)?.confidence ?? null,
      aiResult: result,
      takenAt: meta?.takenAt ? meta.takenAt.toISOString() : null,
      gps: meta?.gps ?? null,
    });
    router.push(`/log/new?h=${id}`);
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

      {/* ── 4-c. 사진 속 마릿수 (AI 추정 — 일지로 넘어가면 마릿수 기본값) ── */}
      {result?.is_fish && result.count_estimate !== null && (
        <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
          <p>
            🔢 사진 속 마릿수(AI 추정): <b>약 {result.count_estimate}마리</b>
          </p>
          {countWarning(result.count_estimate, result.count_confidence) && (
            <p className="mt-1 text-xs text-amber-800">
              ⚠️ {countWarning(result.count_estimate, result.count_confidence)}
            </p>
          )}
        </div>
      )}

      {/* ── 5. 일지에 기록하기 (어종이 정해졌을 때) ── */}
      {selectedSpecies && result && (
        <button
          type="button"
          onClick={handleRecord}
          className="flex h-12 items-center justify-center rounded-xl bg-sky-600 font-bold text-white active:bg-sky-700"
        >
          📝 이 물고기 일지에 기록하기
        </button>
      )}

      {/* ── 6. 어종 정보 카드 ── */}
      {selectedSpecies && <SpeciesCard species={selectedSpecies} today={today} />}
    </div>
  );
}
