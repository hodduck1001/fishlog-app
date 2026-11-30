"use client";
// 조과 기록 입력 폼 (브라우저에서 실행). 새 기록(/log/new)과 수정(/log/[id]/edit)이 같이 씁니다.
//  - initial(기존 기록)이 없으면 → 빈 폼, 저장 시 새로 추가
//  - initial이 있으면 → 기존 값으로 채운 폼, 저장 시 그 기록을 수정
// /identify에서 넘겨받은 값(handoff)이 있으면 → 사진·어종·AI 결과·날짜·GPS를 채운 상태로 시작 (AI 재호출 없음)
// 사진을 고르면 동시에 세 가지가 자동으로 진행됩니다.
//   ① 사진 EXIF에서 촬영 날짜·GPS 꺼내기  → 날짜 칸 채우기, GPS는 /api/region으로 시·도/시·군·구 자동 선택
//      (위치 = 낚시 방식 버튼 [선상][갯바위][방파제] → 시·도 → 시·군·구 → 포인트 직접 입력
//       선상이면 포인트 대신 "선사(배) 이름" — 내가 쓴 선사 이름이 목록에 뜸. 시·도 목록은 data/regions.json)
//   ② 사진을 1024px로 줄여 /api/identify로 어종 판별 (기능 1과 같은 함수·같은 후보 선택 UI)
//      + 사진 속 마릿수 추정 → "마릿수" 칸 기본값 (AI 추정 · 수정 가능)
//   ③ 채비·미끼·낚시대는 콤보박스: 입력칸을 누르면 목록이 펼쳐짐 — "추천"(species.json) / "내가 쓴 것"(내 기록, 같은 어종 먼저·많이 쓴 순)
// 크기: 어류 = 길이(cm), 연체동물 = 무게(kg), 갈치 = 크기(지) — 지는 cm로 바꾸지 않고, 방류 여부도 자동 판단하지 않음(안내만)
// "저장하기" → (새 사진이 있으면) Supabase Storage에 올리고 → catches 테이블에 추가/수정 → /log로 이동

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fromDataUrl, resizeImage, type ResizedImage } from "@/lib/resize-image";
import { clearHandoff, type CatchHandoff } from "@/lib/catch-handoff";
import { readPhotoMeta, type PhotoMeta } from "@/lib/photo-meta";
import { autoSelectId, countWarning, requestIdentify } from "@/lib/identify-api";
import type { IdentifyResult } from "@/lib/identify-types";
import {
  FINGER_SIZE_MAX,
  FINGER_SIZE_OPTIONS,
  SPECIES,
  getDefaultMeasure,
  getSpeciesById,
  splitOptions,
  splitRodOptions,
  usesFingerSize,
  type Species,
} from "@/lib/species";
import { FISHING_TYPES, FISHING_TYPE_ICON, type FishingType } from "@/lib/fishing-style";
import {
  deleteCatchPhoto,
  fetchGearHistory,
  formatFinger,
  formatWeight,
  insertCatch,
  updateCatch,
  uploadCatchPhoto,
  type Catch,
  type GearRow,
  type NewCatch,
} from "@/lib/catches";
import { rankMyGear } from "@/lib/stats";
import GearCombobox from "./gear-combobox";
import { toDatetimeLocalValue } from "@/lib/date-utils";
import { PROVINCES, citiesOf, splitRegionText } from "@/lib/regions";
import PhotoPicker from "@/components/photo-picker";
import CandidatePicker from "@/components/candidate-picker";
import SpecialNoteBox from "@/components/special-note-box";
import SeasonWarningBox from "@/components/season-warning-box";
import { getCatchSeasonWarning, getClosedSeasonNotice } from "@/lib/season";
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
export default function CatchFormContainer({
  initial,
  handoff,
}: {
  initial?: Catch; // 수정할 기존 기록
  handoff?: CatchHandoff; // /identify에서 넘겨받은 값
}) {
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
      handoff={handoff}
      onSaved={() => {
        shouldReset.current = true;
      }}
    />
  );
}

function CatchForm({
  initial,
  handoff,
  onSaved,
}: {
  initial?: Catch;
  handoff?: CatchHandoff;
  onSaved: () => void;
}) {
  const router = useRouter();
  const isEdit = !!initial;
  // 사진을 연달아 바꿨을 때, 이전 사진의 늦게 온 결과가 덮어쓰지 않도록 번호를 매김
  const photoSeq = useRef(0);

  // ── 사진·AI (넘겨받은 값이 있으면 그 사진과 판별 결과로 시작 — AI를 다시 부르지 않음) ──
  const [image, setImage] = useState<ResizedImage | null>(() =>
    handoff ? fromDataUrl(handoff.photoDataUrl) : null,
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [ai, setAi] = useState<AiState>(
    handoff ? { status: "done", result: handoff.aiResult } : { status: "idle" },
  );
  // 넘겨받은 사진을 그대로 쓰는 중인지 (새 사진을 고르면 false)
  const [fromIdentify, setFromIdentify] = useState(!!handoff);

  // 수정 모드에서 이미 저장돼 있는 사진 (새 사진을 고르면 그걸로 교체)
  const savedPhotoUrl = initial?.photo_url ?? null;

  // ── 입력값 (수정 모드면 기존 기록 값으로 시작) ──
  const [speciesId, setSpeciesId] = useState(initial?.species_id ?? handoff?.speciesId ?? "");
  // 마릿수: 수정 모드는 저장된 값, 판별 화면에서 넘어오면 AI 추정값, 아니면 1
  const [countText, setCountText] = useState(() =>
    String(initial?.count ?? handoff?.aiResult.count_estimate ?? 1),
  );
  // 지금 칸의 값이 AI 추정값 그대로인지 (사용자가 고치면 false → "AI 추정" 표시와 안내가 사라짐)
  const [countFromAi, setCountFromAi] = useState(!initial && !!handoff?.aiResult.count_estimate);
  const [caughtAt, setCaughtAt] = useState(() => { // "2026-11-22T14:30"
    if (initial) return toDatetimeLocalValue(new Date(initial.caught_at));
    if (handoff?.takenAt) return toDatetimeLocalValue(new Date(handoff.takenAt));
    return "";
  });
  const [dateSource, setDateSource] = useState<DateSource>(
    handoff ? (handoff.takenAt ? "exif" : "missing") : "none",
  );
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(() => {
    if (initial?.lat != null && initial?.lng != null) return { lat: initial.lat, lng: initial.lng };
    return handoff?.gps ?? null;
  });
  // 지역: 시·도 / 시·군·구 / 포인트. 예전 기록(세 칸이 비고 region만 있음)은 region을 나눠서 채움
  const [place, setPlace] = useState(() => {
    if (!initial) return { province: "", city: "", spot: "" };
    const hasParts = initial.province || initial.city || initial.spot_name;
    const parts = hasParts
      ? { province: initial.province, city: initial.city, spot: initial.spot_name }
      : splitRegionText(initial.region);
    return { province: parts.province ?? "", city: parts.city ?? "", spot: parts.spot ?? "" };
  });
  const [regionStatus, setRegionStatus] = useState<RegionStatus>(
    handoff ? (handoff.gps ? "loading" : "nogps") : "idle",
  );
  // 낚시 방식 (선택 안 함 = null — 예전 기록은 비어 있음). 선상이면 포인트 대신 선사(배) 이름
  const [fishingType, setFishingType] = useState<FishingType | null>(initial?.fishing_type ?? null);
  const [boatName, setBoatName] = useState(initial?.boat_name ?? "");
  const [lengthCm, setLengthCm] = useState(
    initial?.length_cm != null ? String(initial.length_cm) : "",
  );
  // 갈치 크기(지): 버튼(2~6지, 0.5 단위)으로 고르거나 직접 입력
  const [fingerText, setFingerText] = useState(
    initial?.size_finger != null ? String(initial.size_finger) : "",
  );
  // 무게 입력: 어류는 g, 연체동물(species.json category "연체동물" — 문어·주꾸미·오징어류)은 kg으로 입력받음.
  // 입력한 글자와 그때의 단위를 같이 들고 있다가, 어종이 바뀌어 단위가 달라지면 화면에서만 바꿔 보여 줌.
  // DB에는 언제나 weight_g(그램)로 저장 → 기존 기록·통계는 그대로
  const [weightInput, setWeightInput] = useState<{ text: string; unit: WeightUnit }>(() => {
    const unit = weightUnitOf(initial ? getSpeciesById(initial.species_id) : undefined);
    const g = initial?.weight_g;
    return { text: g != null ? String(unit === "kg" ? g / 1000 : g) : "", unit };
  });
  // 기본 칸이 아닌 쪽(어류의 무게, 연체동물의 길이)을 펼쳤는지
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  // 채비·미끼: 빈 칸으로 시작 (수정 모드는 저장돼 있던 값). 비어 있으면 아래 칩을 눌러 고르거나 직접 입력
  const [rig, setRig] = useState(initial?.rig ?? "");
  const [bait, setBait] = useState(initial?.bait ?? "");
  const [rod, setRod] = useState(initial?.rod ?? "");
  // 내가 예전에 쓴 채비·미끼·낚시대·선사 이름 ("내가 쓴 것"용, 처음 한 번 불러옴. 못 불러오면 추천만)
  const [gearRows, setGearRows] = useState<GearRow[]>([]);
  const [memo, setMemo] = useState(initial?.memo ?? "");

  // ── 저장 ──
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // ── 입력값에서 바로 계산되는 값들 ──
  const species = speciesId ? getSpeciesById(speciesId) : undefined;
  const rigOptions = species ? splitOptions(species.rig.method) : [];
  const baitOptions = species ? splitOptions(species.rig.bait) : [];
  const rodOptions = species ? splitRodOptions(species.rig.rod) : [];
  // 목록 안에서 스크롤되니 칩 때(6개)보다 넉넉히. 채비·미끼·낚시대는 같은 어종에 쓴 것 먼저
  const sameSpecies = (r: GearRow) => r.species_id === speciesId;
  const myRigs = rankMyGear(gearRows, (r) => r.rig, sameSpecies, 20);
  const myBaits = rankMyGear(gearRows, (r) => r.bait, sameSpecies, 20);
  const myRods = rankMyGear(gearRows, (r) => r.rod, sameSpecies, 20);
  // 선사 이름은 같은 시·군·구에서 탄 배 먼저
  const myBoats = rankMyGear(gearRows, (r) => r.boat_name, (r) => !!place.city && r.city === place.city, 20);
  const lengthNum = Number(lengthCm);
  const minSize = species?.min_size;
  // 갈치처럼 "지"로 크기를 재는 어종 → 길이(cm) 칸 대신 크기(지) 칸, 금지체장 자동 판단 없음
  const isFinger = usesFingerSize(species);
  const fingerNum = Number(fingerText);
  const countNum = Number(countText);
  const aiCount = ai.status === "done" ? ai.result.count_estimate : null;
  const countNotice = countFromAi && ai.status === "done" ? countWarning(aiCount, ai.result.count_confidence) : null;
  function changeCount(next: string) {
    setCountText(next);
    setCountFromAi(false);
  }
  // 금지 기준이 체중(g)인 어종(대문어 600g)은 길이가 아니라 무게 칸 값으로 판단
  const minByWeight = minSize?.unit === "g";
  // 갈치(지)는 법정 기준(항문장 cm)과 단위가 달라 자동 판단하지 않음
  const isUndersized =
    !isFinger && !!minSize && !minByWeight && lengthCm !== "" && lengthNum > 0 && lengthNum <= minSize.value;
  // 무게: 지금 어종의 단위로 보여 주고(weightText), 저장은 그램(weightGrams)
  const weightUnit = weightUnitOf(species);
  const weightText = convertWeightText(weightInput.text, weightInput.unit, weightUnit);
  const weightGrams =
    weightInput.text === "" ? null : Number(weightInput.text) * (weightInput.unit === "kg" ? 1000 : 1);
  const isUnderweight =
    !!minSize && minByWeight && weightGrams !== null && weightGrams > 0 && weightGrams <= minSize.value;
  // 금어기 검사: 기준은 오늘이 아니라 사용자가 입력한 "잡은 날짜·시각"
  // (state가 아니라 매번 계산하는 값이라, 어종·날짜가 바뀌면 자동으로 다시 계산됨)
  const seasonWarning = getCatchSeasonWarning(species, new Date(caughtAt));
  // 입력한 날짜가 실제로 금어기 기간 안일 때만 빨강/노랑으로 강조 (기간 없이 고시로만 정해지는 어종은 회색 안내만)
  const inPeriodWarning = seasonWarning?.inPeriod ? seasonWarning : null;
  // 날짜와 상관없이 "이 어종에 금어기가 있는지" 상시 안내 (회색)
  const closedNotice = species ? getClosedSeasonNotice(species) : null;
  // 기본 칸: 갈치 → 크기(지), 어류 → 길이, 연체동물(category로 판단) → 무게
  //  두 번째 칸: 갈치·어류 → 무게, 연체동물 → 길이
  const defaultMeasure = getDefaultMeasure(species);
  const primaryMeasure = isFinger ? "finger" : defaultMeasure;
  const secondaryMeasure = defaultMeasure === "length" ? "weight" : "length";
  // 두 번째 칸은 펼쳤거나 이미 값이 있으면 보여줌 (어종을 바꿔도 입력한 값이 숨지 않게)
  // 연체동물이라도 길이 금지체장이 있으면(살오징어 외투장 15cm) 방류 경고를 볼 수 있게 길이 칸도 처음부터 보여줌
  const showSecondary =
    secondaryOpen ||
    (secondaryMeasure === "weight" ? weightInput.text !== "" : lengthCm !== "" || minSize?.unit === "cm");

  // 지역 드롭다운 목록 (목록에 없는 예전 이름이 저장돼 있으면 그 값도 보이게 맨 뒤에 붙임)
  const provinceOptions = PROVINCES.map((p) => p.name);
  if (place.province && !provinceOptions.includes(place.province)) provinceOptions.push(place.province);
  const cityOptions = [...citiesOf(place.province)]; // 복사본 (공용 목록을 바꾸지 않게)
  if (place.city && !cityOptions.includes(place.city)) cityOptions.push(place.city);
  const isBoat = fishingType === "선상";
  // GPS로 시·군·구까지 골랐는데 포인트(선상이면 선사 이름)가 비어 있으면 안내
  const askSpot = regionStatus === "found" && (isBoat ? boatName : place.spot).trim() === "";

  // ── 사진을 골랐을 때 ──
  async function handlePhoto(file: File) {
    const seq = ++photoSeq.current;
    const isLatest = () => seq === photoSeq.current;

    setPhotoBusy(true);
    setFromIdentify(false);
    if (countFromAi) {
      setCountText("1"); // 새 사진의 AI 추정을 기다리는 동안
    }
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
    await lookupRegion(meta.gps, isLatest);
  }

  // GPS → 지역명 (카카오 역지오코딩, /api/region)
  async function lookupRegion(point: { lat: number; lng: number }, isLatest: () => boolean) {
    try {
      const res = await fetch(`/api/region?lat=${point.lat}&lng=${point.lng}`);
      const data: { province?: string | null; city?: string | null } = await res.json();
      if (!isLatest()) return;
      if (res.ok && data.province) {
        // 시·도/시·군·구만 자동 선택하고 포인트는 비워 둠 (사용자가 적도록 안내)
        setPlace((p) => ({ ...p, province: data.province ?? "", city: data.city ?? "" }));
        setRegionStatus("found");
      } else {
        setRegionStatus(res.ok ? "notfound" : "error");
      }
    } catch {
      if (isLatest()) setRegionStatus("error");
    }
  }

  // 넘겨받은 사진에 GPS가 있으면 처음 한 번 지역명 찾기 (새 사진을 고르면 그 결과는 버림)
  const handoffRegionAsked = useRef(false); // 개발 모드에서 effect가 두 번 돌아도 한 번만 묻기
  useEffect(() => {
    if (!handoff?.gps || handoffRegionAsked.current) return;
    handoffRegionAsked.current = true;
    void lookupRegion(handoff.gps, () => photoSeq.current === 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 폼이 만들어질 때 한 번만 (handoff는 key로 고정)
  }, []);

  // 내가 썼던 채비·미끼 불러오기 (실패해도 폼은 그대로 — 추천 칩만 보임)
  useEffect(() => {
    let cancelled = false;
    fetchGearHistory()
      .then((rows) => {
        if (!cancelled) setGearRows(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // ② AI 어종 판별 (기능 1과 같은 /api/identify 사용)
  async function runIdentify(base64: string, isLatest: () => boolean) {
    setAi({ status: "loading" });
    try {
      const result = await requestIdentify(base64);
      if (!isLatest()) return;
      setAi({ status: "done", result });
      const id = autoSelectId(result); // 확신도 0.6 이상이면 자동 선택
      if (id) setSpeciesId(id);
      // 마릿수: 사용자가 직접 고치지 않았으면 AI 추정값으로 (새 기록이거나 AI 값을 쓰던 중일 때)
      if (result.count_estimate && (countFromAi || (!initial && countText === "1"))) {
        setCountText(String(result.count_estimate));
        setCountFromAi(true);
      }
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
    if (!(Number.isInteger(countNum) && countNum >= 1 && countNum <= 9999)) {
      return setSaveError("마릿수는 1 이상의 정수로 입력해 주세요.");
    }
    if (lengthCm !== "" && !(lengthNum > 0 && lengthNum < 1000)) {
      return setSaveError("길이는 0보다 큰 숫자(cm)로 입력해 주세요.");
    }
    if (isFinger && fingerText !== "" && !(fingerNum > 0 && fingerNum <= FINGER_SIZE_MAX)) {
      return setSaveError(`크기는 0보다 크고 ${FINGER_SIZE_MAX}지 이하인 숫자로 입력해 주세요.`);
    }
    if (weightGrams !== null && !(weightGrams > 0 && weightGrams < 1000000)) {
      return setSaveError(`무게는 0보다 큰 숫자(${weightUnit})로 입력해 주세요.`);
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
        // 예전 region 칸도 "시·도 시·군·구"로 계속 채움 (예전 코드·통계와 호환)
        region: [place.province, place.city].filter(Boolean).join(" ") || null,
        province: place.province || null,
        city: place.city || null,
        // 선상이면 포인트 대신 선사(배) 이름 (화면에 보이는 칸만 저장)
        fishing_type: fishingType,
        spot_name: isBoat ? null : place.spot.trim() || null,
        boat_name: isBoat ? boatName.trim() || null : null,
        count: countNum,
        length_cm: lengthCm === "" ? null : Math.round(lengthNum * 10) / 10,
        // 크기(지)는 갈치일 때만 (다른 어종으로 바꿨으면 저장하지 않음)
        size_finger: isFinger && fingerText !== "" ? Math.round(fingerNum * 10) / 10 : null,
        weight_g: weightGrams === null ? null : Math.round(weightGrams * 10) / 10, // kg으로 입력했어도 g로 저장
        rig: rig.trim() || null,
        bait: bait.trim() || null,
        rod: rod.trim() || null,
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
      if (handoff) clearHandoff(); // 넘겨받은 값은 다 썼으니 지움
      onSaved(); // 다음에 이 화면에 오면 새로 시작하도록 표시
      router.push("/log");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "저장하지 못했어요.");
      setSaving(false);
    }
  }

  // ── 최대어 길이·무게 입력칸 (둘 다 선택 입력. 여러 마리면 가장 큰 개체 기준) ──
  const lengthSection = (
    <Section title="📏 최대어 길이 (cm)">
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
      {minSize && !isFinger && !minByWeight && (
        <Hint>
          ⓘ 방류 경고는 최대어 기준이에요. 금지체장({minSize.measure} {minSize.value}
          {minSize.unit}) 이하 개체는 방류 대상이에요.
        </Hint>
      )}
      {species && !minSize && <Hint>{withTopic(species.name_ko)} 법정 금지체장이 없어요.</Hint>}
    </Section>
  );

  // ── 갈치 크기(지): 2~6지 버튼(0.5 단위) + 직접 입력. 금지체장은 안내만 (지 ↔ cm 환산하지 않음) ──
  const fingerSection = (
    <Section title="📏 최대어 크기 (지)">
      <Hint>지 = 갈치 몸통 폭을 손가락 개수로 잰 단위</Hint>
      <div role="group" aria-label="크기(지) 고르기" className="grid grid-cols-5 gap-1.5">
        {FINGER_SIZE_OPTIONS.map((v) => {
          const picked = fingerText !== "" && fingerNum === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={picked}
              onClick={() => setFingerText(String(v))}
              className={`h-10 rounded-lg border text-sm font-semibold ${
                picked ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300 bg-white text-slate-700"
              }`}
            >
              {formatFinger(v)}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          step="0.5"
          min="0"
          max={FINGER_SIZE_MAX}
          value={fingerText}
          onChange={(e) => setFingerText(e.target.value)}
          placeholder="직접 입력 (예: 3.5)"
          aria-label="크기(지) 직접 입력"
          className={`${inputClass} flex-1`}
        />
        <span className="text-sm text-slate-600">지</span>
      </div>
      {minSize && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          ⚠️ 법정 기준은 {minSize.measure} {minSize.value}
          {minSize.unit}예요. 작은 갈치(풀치)는 방류해 주세요.
        </p>
      )}
      <Hint>지와 cm는 서로 바꿀 수 없어서 방류 대상인지 자동으로 판단하지 않아요.</Hint>
    </Section>
  );

  const weightSection = (
    <Section title={`⚖️ 최대어 무게 (${weightUnit})`}>
      <input
        type="number"
        inputMode="decimal"
        step={weightUnit === "kg" ? "0.01" : "1"}
        min="0"
        value={weightText}
        onChange={(e) => setWeightInput({ text: e.target.value, unit: weightUnit })}
        placeholder={weightUnit === "kg" ? "예: 1.2 (소수점 가능)" : "예: 350 (1kg = 1000g)"}
        className={inputClass}
      />
      {weightGrams !== null && weightGrams > 0 && <Hint>일지 표시: {formatWeight(weightGrams)}</Hint>}
      {/* 체중 기준 금지(대문어 600g 등): 길이 칸과 같은 방류 경고를 무게 칸에서 */}
      {isUnderweight && minSize && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
          🚫 방류 대상이에요! {withTopic(species?.name_ko ?? "")} {minSize.measure} {minSize.value}
          {minSize.unit} 이하는 잡으면 안 돼요.
        </p>
      )}
      {minSize && minByWeight && (
        <Hint>
          ⓘ 방류 경고는 최대어 기준이에요. 금지체중({minSize.measure} {minSize.value}
          {minSize.unit}) 이하 개체는 방류 대상이에요.
        </Hint>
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
        {fromIdentify && (
          <p className="text-xs text-slate-500">
            🔍 어종 판별 화면에서 넘겨받은 사진이에요. AI 판별은 다시 하지 않아요.
          </p>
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
        {/* 금어기 상시 안내 (어종만 정해지면 날짜와 상관없이 표시) */}
        {closedNotice && (
          <div className="text-xs text-slate-500">
            <p>{closedNotice.text}</p>
            {closedNotice.note && !inPeriodWarning && (
              <p className="mt-0.5 text-[11px] text-slate-400">※ {closedNotice.note}</p>
            )}
          </div>
        )}
        {/* 입력한 날짜가 금어기 안이면 강조: 어종이나 날짜를 바꾸면 바로 다시 계산됨 (lib/season.ts 공용 함수) */}
        <SeasonWarningBox warning={inPeriodWarning} />
      </Section>

      <Section title="📍 낚시 방식·위치">
        {/* 낚시 방식: 다시 누르면 선택 해제 (예전 기록처럼 비워 둘 수 있음) */}
        <div role="group" aria-label="낚시 방식" className="grid grid-cols-3 gap-1.5">
          {FISHING_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={fishingType === t}
              onClick={() => setFishingType((cur) => (cur === t ? null : t))}
              className={`h-11 rounded-lg border text-sm font-semibold ${
                fishingType === t ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300 bg-white text-slate-700"
              }`}
            >
              {FISHING_TYPE_ICON[t]} {t}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={place.province}
            onChange={(e) => {
              const province = e.target.value;
              // 시·도를 바꾸면, 그 시·도에 없는 시·군·구는 비움
              setPlace((p) => ({ ...p, province, city: citiesOf(province).includes(p.city) ? p.city : "" }));
            }}
            aria-label="시·도"
            className={inputClass}
          >
            <option value="">시·도</option>
            {provinceOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={place.city}
            onChange={(e) => setPlace((p) => ({ ...p, city: e.target.value }))}
            disabled={!place.province}
            aria-label="시·군·구"
            className={`${inputClass} disabled:bg-slate-100 disabled:text-slate-400`}
          >
            <option value="">시·군·구</option>
            {cityOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {/* 선상 → 선사(배) 이름 (내가 쓴 이름이 목록에), 갯바위·방파제·미선택 → 포인트 */}
        {isBoat ? (
          <GearCombobox
            label="선사(배) 이름"
            value={boatName}
            onChange={setBoatName}
            mine={myBoats}
            recommended={[]}
            placeholder="선사(배) 이름 (예: 대천 ○○호)"
            emptyText="아직 기록한 선사가 없어요. 직접 입력하면 다음부터 목록에 나와요."
          />
        ) : (
          <input
            type="text"
            value={place.spot}
            onChange={(e) => setPlace((p) => ({ ...p, spot: e.target.value }))}
            placeholder="포인트 (예: 비응항, 외연도 남쪽 여)"
            aria-label="포인트"
            className={`${inputClass} ${askSpot ? "border-amber-400 ring-2 ring-amber-200" : ""}`}
          />
        )}
        {regionStatus === "loading" && <Hint>사진의 GPS로 시·도/시·군·구를 찾는 중…</Hint>}
        {regionStatus === "found" && (
          <Hint>
            ✅ 사진의 GPS 위치로 시·도/시·군·구를 골랐어요.
            {askSpot && (isBoat ? " 선사 이름을 적어 두면 선사 랭킹에 모여요." : " 포인트 이름을 적어 두면 포인트 랭킹에 모여요.")}
          </Hint>
        )}
        {regionStatus === "nogps" && <Hint>사진에 위치 정보가 없어요. 직접 골라 주세요.</Hint>}
        {regionStatus === "notfound" && (
          <Hint>GPS 위치의 시·군·구를 찾지 못했어요(바다 위 좌표일 수 있어요). 직접 골라 주세요.</Hint>
        )}
        {regionStatus === "error" && <Hint>지역 찾기에 실패했어요. 직접 골라 주세요.</Hint>}
      </Section>

      {/* ── 마릿수 (AI 추정이 기본값, −/+ 또는 직접 입력) ── */}
      <Section title="🔢 마릿수">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => changeCount(String(Math.max(1, (Number.isFinite(countNum) ? Math.round(countNum) : 1) - 1)))}
            disabled={countNum <= 1}
            aria-label="한 마리 빼기"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl font-bold text-slate-700 disabled:opacity-40"
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={countText}
            onChange={(e) => changeCount(e.target.value)}
            aria-label="마릿수"
            className="h-11 w-20 rounded-lg border border-slate-300 bg-white text-center text-lg font-bold text-slate-900"
          />
          <button
            type="button"
            onClick={() => changeCount(String((Number.isFinite(countNum) ? Math.round(countNum) : 0) + 1))}
            aria-label="한 마리 더하기"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl font-bold text-slate-700"
          >
            +
          </button>
          <span className="text-sm whitespace-nowrap text-slate-600">마리</span>
        </div>
        {countFromAi && (
          <span className="self-start rounded-full bg-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-800">
            🤖 AI 추정 · 수정 가능
          </span>
        )}
        {countNotice && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900">⚠️ {countNotice}</p>
        )}
        {ai.status === "loading" && !initial && <Hint>AI가 사진 속 마릿수도 세는 중…</Hint>}
      </Section>

      {/* ── 크기: 기본 칸(갈치=지, 어류=길이, 연체동물=무게)을 먼저, 다른 칸은 버튼으로 펼치기 ── */}
      {primaryMeasure === "finger" ? fingerSection : primaryMeasure === "length" ? lengthSection : weightSection}
      {/* 예전에 cm로 적은 갈치 기록은 그 값이 지워지지 않게 길이 칸도 보여 줌 */}
      {isFinger && lengthCm !== "" && lengthSection}
      {showSecondary ? (
        secondaryMeasure === "weight" ? weightSection : lengthSection
      ) : (
        <button
          type="button"
          onClick={() => setSecondaryOpen(true)}
          className="self-start text-sm text-sky-700"
        >
          + 최대어 {secondaryMeasure === "weight" ? `무게(${weightUnit})` : "길이(cm)"}도 입력하기
        </button>
      )}

      {/* ── 채비·미끼·낚시대 ── */}
      <Section title="🪝 사용 채비">
        <GearCombobox
          label="사용 채비"
          value={rig}
          onChange={setRig}
          mine={myRigs}
          recommended={rigOptions}
          placeholder="눌러서 고르거나 직접 입력"
        />
      </Section>

      <Section title="🪱 사용 미끼">
        <GearCombobox
          label="사용 미끼"
          value={bait}
          onChange={setBait}
          mine={myBaits}
          recommended={baitOptions}
          placeholder="눌러서 고르거나 직접 입력"
        />
      </Section>

      <Section title="🎣 사용 낚시대">
        <GearCombobox
          label="사용 낚시대"
          value={rod}
          onChange={setRod}
          mine={myRods}
          recommended={rodOptions}
          placeholder="눌러서 고르거나 직접 입력"
        />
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

// ── 무게 단위 ──────────────────────────────────────────────────────

type WeightUnit = "g" | "kg";

/** species.json category가 "연체동물"(참문어·주꾸미·갑오징어·살오징어·무늬오징어 …)이면 kg, 그 밖은 g */
function weightUnitOf(species: Species | undefined): WeightUnit {
  return species?.category === "연체동물" ? "kg" : "g";
}

/** 입력 글자를 다른 단위로 바꿔 보여 주기 (같은 단위면 그대로 — 입력 중인 "1." 같은 글자가 깨지지 않게) */
function convertWeightText(text: string, from: WeightUnit, to: WeightUnit): string {
  if (text === "" || from === to) return text;
  const n = Number(text);
  if (!Number.isFinite(n)) return text;
  return String(Math.round((from === "kg" ? n * 1000 : n / 1000) * 1000) / 1000);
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
