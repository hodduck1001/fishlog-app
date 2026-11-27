"use client";
// 조과 기록 입력 폼 (브라우저에서 실행). 새 기록(/log/new)과 수정(/log/[id]/edit)이 같이 씁니다.
//  - initial(기존 기록)이 없으면 → 빈 폼, 저장 시 새로 추가
//  - initial이 있으면 → 기존 값으로 채운 폼, 저장 시 그 기록을 수정
// 사진을 고르면 동시에 세 가지가 자동으로 진행됩니다.
//   ① 사진 EXIF에서 촬영 날짜·GPS 꺼내기  → 날짜 칸 채우기, GPS는 /api/region으로 지역명 변환
//   ② 사진을 1024px로 줄여 /api/identify로 어종 판별 (기능 1과 같은 함수·같은 후보 선택 UI)
//   ③ 어종이 정해지면 species.json의 채비·미끼를 추천값으로 표시
// "저장하기" → (새 사진이 있으면) Supabase Storage에 올리고 → catches 테이블에 추가/수정 → /log로 이동

import { useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { resizeImage, type ResizedImage } from "@/lib/resize-image";
import { readPhotoMeta, type PhotoMeta } from "@/lib/photo-meta";
import { autoSelectId, requestIdentify } from "@/lib/identify-api";
import type { IdentifyResult } from "@/lib/identify-types";
import { SPECIES, getDefaultMeasure, getSpeciesById, splitOptions } from "@/lib/species";
import {
  deleteCatchPhoto,
  formatWeight,
  insertCatch,
  updateCatch,
  uploadCatchPhoto,
  type Catch,
  type NewCatch,
} from "@/lib/catches";
import { toDatetimeLocalValue } from "@/lib/date-utils";
import PhotoPicker from "@/components/photo-picker";
import CandidatePicker from "@/components/candidate-picker";
import SpecialNoteBox from "@/components/special-note-box";
import SeasonWarningBox from "@/components/season-warning-box";
import { getCatchSeasonWarning } from "@/lib/season";
import { withTopic } from "@/lib/korean"; // "넙치는" / "조피볼락은" 조사 붙이기

type AiState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; result: IdentifyResult }
  | { status: "error"; message: string };

type DateSource = "none" | "exif" | "missing";
type RegionStatus = "idle" | "nogps" | "loading" | "found" | "notfound" | "error";

/**
 * 폼을 감싸는 껍데기.
 * Next 16(cacheComponents)은 페이지를 떠나도 화면을 없애지 않고 "숨겨 두었다가" 돌아오면 그대로 보여줌.
 * → 작성 중이던 내용은 유지되지만, 저장을 끝낸 폼까지 남아 있으면 곤란함.
 * 그래서 저장에 성공했을 때만 표시해 두었다가, 화면이 숨겨지는 순간 key를 바꿔 폼을 새로 만듦.
 * (key가 바뀌면 React는 그 컴포넌트를 버리고 빈 상태로 새로 만든다)
 */
export default function CatchFormContainer({ initial }: { initial?: Catch }) {
  const [formKey, setFormKey] = useState(0);
  const shouldReset = useRef(false);

  useLayoutEffect(() => {
    // 이 함수(cleanup)는 화면이 숨겨질 때 실행됨
    return () => {
      if (shouldReset.current) {
        shouldReset.current = false;
        setFormKey((k) => k + 1);
      }
    };
  }, []);

  return (
    <CatchForm
      key={formKey}
      initial={initial}
      onSaved={() => {
        shouldReset.current = true;
      }}
    />
  );
}

function CatchForm({ initial, onSaved }: { initial?: Catch; onSaved: () => void }) {
  const router = useRouter();
  const isEdit = !!initial;
  // 사진을 연달아 바꿨을 때, 이전 사진의 늦게 온 결과가 덮어쓰지 않도록 번호를 매김
  const photoSeq = useRef(0);

  // ── 사진·AI ──
  const [image, setImage] = useState<ResizedImage | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [ai, setAi] = useState<AiState>({ status: "idle" });

  // 수정 모드에서 이미 저장돼 있는 사진 (새 사진을 고르면 그걸로 교체)
  const savedPhotoUrl = initial?.photo_url ?? null;

  // ── 입력값 (수정 모드면 기존 기록 값으로 시작) ──
  const [speciesId, setSpeciesId] = useState(initial?.species_id ?? "");
  const [caughtAt, setCaughtAt] = useState( // "2026-11-22T14:30"
    initial ? toDatetimeLocalValue(new Date(initial.caught_at)) : "",
  );
  const [dateSource, setDateSource] = useState<DateSource>("none");
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(
    initial?.lat != null && initial?.lng != null ? { lat: initial.lat, lng: initial.lng } : null,
  );
  const [region, setRegion] = useState(initial?.region ?? "");
  const [regionStatus, setRegionStatus] = useState<RegionStatus>("idle");
  const [lengthCm, setLengthCm] = useState(
    initial?.length_cm != null ? String(initial.length_cm) : "",
  );
  const [weightG, setWeightG] = useState(
    initial?.weight_g != null ? String(initial.weight_g) : "",
  );
  // 기본 칸이 아닌 쪽(어류의 무게, 연체동물의 길이)을 펼쳤는지
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  // null = 사용자가 아직 손대지 않음 → 어종의 추천 채비/미끼를 대신 보여줌
  // (수정 모드에서는 저장돼 있던 값을 그대로 보여주기 위해 처음부터 값을 넣어 둠)
  const [rigInput, setRigInput] = useState<string | null>(initial ? (initial.rig ?? "") : null);
  const [baitInput, setBaitInput] = useState<string | null>(initial ? (initial.bait ?? "") : null);
  const [memo, setMemo] = useState(initial?.memo ?? "");

  // ── 저장 ──
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // ── 입력값에서 바로 계산되는 값들 ──
  const species = speciesId ? getSpeciesById(speciesId) : undefined;
  const rigOptions = species ? splitOptions(species.rig.method) : [];
  const baitOptions = species ? splitOptions(species.rig.bait) : [];
  const rig = rigInput ?? rigOptions[0] ?? "";
  const bait = baitInput ?? baitOptions[0] ?? "";
  const lengthNum = Number(lengthCm);
  const minSize = species?.min_size;
  const isUndersized =
    !!minSize && lengthCm !== "" && lengthNum > 0 && lengthNum <= minSize.value;
  const weightNum = Number(weightG);
  // 금어기 검사: 기준은 오늘이 아니라 사용자가 입력한 "잡은 날짜·시각"
  // (state가 아니라 매번 계산하는 값이라, 어종·날짜가 바뀌면 자동으로 다시 계산됨)
  const seasonWarning = getCatchSeasonWarning(species, new Date(caughtAt));
  // 어류 → 길이 칸이 기본, 연체동물(문어·주꾸미·갑오징어) → 무게 칸이 기본
  const defaultMeasure = getDefaultMeasure(species);
  // 다른 쪽 칸은 펼쳤거나 이미 값이 있으면 보여줌 (어종을 바꿔도 입력한 값이 숨지 않게)
  const showSecondary =
    secondaryOpen || (defaultMeasure === "length" ? weightG !== "" : lengthCm !== "");

  // ── 사진을 골랐을 때 ──
  async function handlePhoto(file: File) {
    const seq = ++photoSeq.current;
    const isLatest = () => seq === photoSeq.current;

    setPhotoBusy(true);
    setAi({ status: "idle" });
    setSpeciesId("");
    setSaveError(null);

    const metaPromise = readPhotoMeta(file); // 원본에서 EXIF 읽기 (줄이기와 동시에)

    let resized: ResizedImage;
    try {
      resized = await resizeImage(file);
    } catch {
      if (isLatest()) {
        setImage(null);
        setPhotoBusy(false);
        setAi({ status: "error", message: "사진을 불러오지 못했어요. 다른 사진을 골라 주세요." });
      }
      return;
    }
    if (!isLatest()) return;
    setImage(resized);
    setPhotoBusy(false);

    // ①과 ②를 동시에 진행 (서로 기다리지 않음)
    void metaPromise.then((meta) => fillFromPhotoMeta(meta, isLatest));
    void runIdentify(resized.base64, isLatest);
  }

  // ① 날짜·위치 채우기
  async function fillFromPhotoMeta(meta: PhotoMeta, isLatest: () => boolean) {
    if (!isLatest()) return;
    if (meta.takenAt) {
      setCaughtAt(toDatetimeLocalValue(meta.takenAt));
      setDateSource("exif");
    } else {
      setDateSource("missing");
    }

    if (!meta.gps) {
      setGps(null);
      setRegionStatus("nogps");
      return;
    }
    setGps(meta.gps);
    setRegionStatus("loading");
    try {
      const res = await fetch(`/api/region?lat=${meta.gps.lat}&lng=${meta.gps.lng}`);
      const data: { region?: string | null } = await res.json();
      if (!isLatest()) return;
      if (res.ok && data.region) {
        setRegion(data.region);
        setRegionStatus("found");
      } else {
        setRegionStatus(res.ok ? "notfound" : "error");
      }
    } catch {
      if (isLatest()) setRegionStatus("error");
    }
  }

  // ② AI 어종 판별 (기능 1과 같은 /api/identify 사용)
  async function runIdentify(base64: string, isLatest: () => boolean) {
    setAi({ status: "loading" });
    try {
      const result = await requestIdentify(base64);
      if (!isLatest()) return;
      setAi({ status: "done", result });
      const id = autoSelectId(result); // 확신도 0.6 이상이면 자동 선택
      if (id) setSpeciesId(id);
    } catch (err) {
      if (isLatest()) {
        setAi({
          status: "error",
          message: err instanceof Error ? err.message : "어종 판별에 실패했어요.",
        });
      }
    }
  }

  // ── 저장하기 ──
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);

    if (!species) return setSaveError("어종을 골라 주세요.");
    const caughtDate = new Date(caughtAt);
    if (!caughtAt || Number.isNaN(caughtDate.getTime())) {
      return setSaveError("잡은 날짜와 시각을 입력해 주세요.");
    }
    if (lengthCm !== "" && !(lengthNum > 0 && lengthNum < 1000)) {
      return setSaveError("길이는 0보다 큰 숫자(cm)로 입력해 주세요.");
    }
    if (weightG !== "" && !(weightNum > 0 && weightNum < 1000000)) {
      return setSaveError("무게는 0보다 큰 숫자(g)로 입력해 주세요.");
    }

    // AI 확신도: 이번에 AI가 고른 후보 중에서 저장했다면 그 확신도,
    // 수정 모드에서 어종을 그대로 뒀다면 기존 값 유지, 직접 고른 어종이면 null
    let aiConfidence: number | null = null;
    if (ai.status === "done") {
      aiConfidence = ai.result.candidates.find((c) => c.id === species.id)?.confidence ?? null;
    } else if (initial && initial.species_id === species.id) {
      aiConfidence = initial.ai_confidence;
    }

    setSaving(true);
    try {
      // 새 사진을 골랐으면 올리고, 아니면 기존 사진 그대로
      const photoUrl = image ? await uploadCatchPhoto(image.blob) : savedPhotoUrl;
      const fields: NewCatch = {
        species_id: species.id,
        species_name: species.name_ko,
        caught_at: caughtDate.toISOString(),
        lat: gps?.lat ?? null,
        lng: gps?.lng ?? null,
        region: region.trim() || null,
        length_cm: lengthCm === "" ? null : Math.round(lengthNum * 10) / 10,
        weight_g: weightG === "" ? null : Math.round(weightNum * 10) / 10,
        rig: rig.trim() || null,
        bait: bait.trim() || null,
        memo: memo.trim() || null,
        photo_url: photoUrl,
        ai_confidence: aiConfidence,
      };

      if (initial) {
        await updateCatch(initial.id, fields);
        // 사진을 바꿨으면 예전 사진 파일은 저장소에서 정리
        if (image && savedPhotoUrl) await deleteCatchPhoto(savedPhotoUrl);
      } else {
        await insertCatch(fields);
      }
      onSaved(); // 다음에 이 화면에 오면 새로 시작하도록 표시
      router.push("/log");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "저장하지 못했어요.");
      setSaving(false);
    }
  }

  // ── 길이·무게 입력칸 (둘 다 선택 입력) ──
  const lengthSection = (
    <Section title="📏 길이 (cm)">
      <input
        type="number"
        inputMode="decimal"
        step="0.1"
        min="0"
        value={lengthCm}
        onChange={(e) => setLengthCm(e.target.value)}
        placeholder="예: 42"
        className={inputClass}
      />
      {isUndersized && minSize && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
          🚫 방류 대상이에요! {withTopic(species?.name_ko ?? "")} {minSize.measure}{" "}
          {minSize.value}
          {minSize.unit} 이하는 잡으면 안 돼요.
        </p>
      )}
      {species && !minSize && <Hint>{withTopic(species.name_ko)} 법정 금지체장이 없어요.</Hint>}
    </Section>
  );

  const weightSection = (
    <Section title="⚖️ 무게 (g)">
      <input
        type="number"
        inputMode="decimal"
        step="1"
        min="0"
        value={weightG}
        onChange={(e) => setWeightG(e.target.value)}
        placeholder="예: 1000 (1kg = 1000g)"
        className={inputClass}
      />
      {weightG !== "" && weightNum > 0 && (
        <Hint>일지 표시: {formatWeight(weightNum)}</Hint>
      )}
    </Section>
  );

  return (
    <form onSubmit={handleSave} className="mt-5 flex flex-col gap-5">
      {/* ── 사진 ── */}
      <Section title="📷 사진">
        <PhotoPicker onSelect={handlePhoto} disabled={saving} />
        {photoBusy && <p className="text-sm text-slate-500">사진을 준비하는 중…</p>}
        {(image || savedPhotoUrl) && (
          <div className="overflow-hidden rounded-xl bg-white shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL 또는 Supabase 공개 URL */}
            <img
              src={image ? image.dataUrl : savedPhotoUrl!}
              alt="올린 사진"
              className="max-h-64 w-full object-contain"
            />
          </div>
        )}
        {isEdit && !image && savedPhotoUrl && (
          <p className="text-xs text-slate-500">사진을 바꾸려면 위 버튼으로 새 사진을 골라 주세요.</p>
        )}
      </Section>

      {/* ── 어종 ── */}
      <Section title="🐟 어종">
        {ai.status === "loading" && (
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-sky-600 border-t-transparent" />
            AI가 어종을 살펴보는 중…
          </p>
        )}
        {ai.status === "error" && (
          <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            😥 {ai.message} 아래에서 직접 골라 주세요.
          </p>
        )}
        {ai.status === "done" && (
          <CandidatePicker result={ai.result} selectedId={speciesId} onSelect={setSpeciesId} />
        )}
        <select
          value={speciesId}
          onChange={(e) => setSpeciesId(e.target.value)}
          className={inputClass}
          required
        >
          <option value="">어종 직접 고르기</option>
          {SPECIES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name_ko}
              {s.aliases.length ? ` (${s.aliases.join(", ")})` : ""}
            </option>
          ))}
        </select>
        {/* 생태계교란 생물 등 별도 법적 주의사항 (special_note가 있는 어종만) */}
        <SpecialNoteBox note={species?.special_note} />
      </Section>

      {/* ── 날짜·위치 ── */}
      <Section title="📅 잡은 날짜·시각">
        <div className="flex gap-2">
          <input
            type="datetime-local"
            value={caughtAt}
            onChange={(e) => setCaughtAt(e.target.value)}
            className={`${inputClass} flex-1`}
            required
          />
          <button
            type="button"
            onClick={() => setCaughtAt(toDatetimeLocalValue(new Date()))}
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            지금
          </button>
        </div>
        {dateSource === "exif" && <Hint>✅ 사진의 촬영 날짜로 채웠어요.</Hint>}
        {dateSource === "missing" && <Hint>사진에 날짜 정보가 없어요. 직접 입력해 주세요.</Hint>}
        {/* 금어기 경고: 어종이나 날짜를 바꾸면 화면이 다시 그려지면서 바로 다시 계산됨 */}
        <SeasonWarningBox warning={seasonWarning} />
      </Section>

      <Section title="📍 지역">
        <input
          type="text"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          placeholder="예: 충청남도 태안군"
          className={inputClass}
        />
        {regionStatus === "loading" && <Hint>사진의 GPS로 지역명을 찾는 중…</Hint>}
        {regionStatus === "found" && <Hint>✅ 사진의 GPS 위치로 찾았어요.</Hint>}
        {regionStatus === "nogps" && <Hint>사진에 위치 정보가 없어요. 직접 입력해 주세요.</Hint>}
        {regionStatus === "notfound" && (
          <Hint>GPS 위치의 지역명을 찾지 못했어요(바다 위 좌표일 수 있어요). 직접 입력해 주세요.</Hint>
        )}
        {regionStatus === "error" && <Hint>지역명 변환에 실패했어요. 직접 입력해 주세요.</Hint>}
      </Section>

      {/* ── 크기: 기본 칸(어류=길이, 연체동물=무게)을 먼저, 다른 칸은 버튼으로 펼치기 ── */}
      {defaultMeasure === "length" ? lengthSection : weightSection}
      {showSecondary ? (
        defaultMeasure === "length" ? weightSection : lengthSection
      ) : (
        <button
          type="button"
          onClick={() => setSecondaryOpen(true)}
          className="self-start text-sm text-sky-700"
        >
          + {defaultMeasure === "length" ? "무게(g)" : "길이(cm)"}도 입력하기
        </button>
      )}

      {/* ── 채비·미끼 ── */}
      <Section title="🎣 사용 채비">
        <input
          type="text"
          value={rig}
          onChange={(e) => setRigInput(e.target.value)}
          placeholder="예: 다운샷 채비"
          className={inputClass}
        />
        <Suggestions options={rigOptions} current={rig} onPick={setRigInput} />
      </Section>

      <Section title="🪱 사용 미끼">
        <input
          type="text"
          value={bait}
          onChange={(e) => setBaitInput(e.target.value)}
          placeholder="예: 크릴"
          className={inputClass}
        />
        <Suggestions options={baitOptions} current={bait} onPick={setBaitInput} />
      </Section>

      {/* ── 메모 ── */}
      <Section title="📝 메모">
        <textarea
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          rows={3}
          placeholder="물때, 날씨, 포인트 특징 등"
          className={inputClass}
        />
      </Section>

      {saveError && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          😥 {saveError}
        </p>
      )}

      <button
        type="submit"
        disabled={saving || photoBusy}
        className="flex h-14 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-lg font-bold text-white active:bg-emerald-700 disabled:bg-slate-400"
      >
        {saving ? (
          <>
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            저장하는 중…
          </>
        ) : (
          isEdit ? "💾 수정 내용 저장하기" : "💾 저장하기"
        )}
      </button>
    </form>
  );
}

// ── 작은 화면 부품들 ──────────────────────────────────────────────────


const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold text-slate-800">{title}</h2>
      {children}
    </section>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-slate-500">{children}</p>;
}

/** species.json의 추천 채비/미끼를 버튼으로 보여주고, 누르면 입력칸에 채움 */
function Suggestions({
  options,
  current,
  onPick,
}: {
  options: string[];
  current: string;
  onPick: (value: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-slate-500">추천:</span>
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onPick(opt)}
          className={`rounded-full border px-2.5 py-1 text-xs ${
            opt === current
              ? "border-sky-600 bg-sky-600 text-white"
              : "border-sky-200 bg-white text-sky-800"
          }`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}
