// 낚시 방식(선상 / 갯바위 / 방파제)과 낚시법(루어 / 찌 / 원투) — 서버·화면 공용 (순수 계산)
//  - 일지 기록: 낚시 방식 버튼, 카드 아이콘 🚤/🪨/🧱
//  - 포인트 추천: 요청한 방식에 맞는 채비·낚시대만 골라 AI에게 넘김 (species.json rig 글자로 판단)
//
// species.json의 rig.method·rig.rod는 "다운샷 채비(선상), 지그헤드 루어(연안)"처럼 쉼표(낚시대는 " / ")로
// 나눈 여러 개라서, 한 개씩 글자 속 낱말로 어느 방식·낚시법인지 가려냄.
//   선상 낱말: 선상, 외줄, 집어등, 팁런, 타이라바
//   연안 낱말: 연안, 갯바위, 방파제, 워킹, 테트라포드, 구멍치기, 쇼어, 민장대, 원투
//   → 둘 다 없으면 "어느 쪽이든 가능", 둘 다 있으면(에깅(워킹·팁런)) 역시 둘 다
//   루어 낱말: 루어, 지그(지그헤드·메탈지그), 웜, 에기·에깅, 지깅, 캐스팅, 타이라바, 미노우, 바이브, 아징, 스푼, 펜슬, 포퍼, 다운샷, 텍사스
//   찌 낱말: 찌 (찌낚시, 릴찌, 구멍찌)      원투 낱말: 원투
//   예) "다운샷 채비(선상)" → 선상 · 루어 / "찌낚시(갯바위)" → 연안 · 찌 / "카드채비(사비키)" → 어느 쪽이든 · 낚시법 없음

import type { Species } from "@/lib/species";
import { splitOptions, splitRodOptions } from "@/lib/species";

/** 일지에 저장하는 낚시 방식 (DB catches.fishing_type) */
export type FishingType = "선상" | "갯바위" | "방파제";
export const FISHING_TYPES: FishingType[] = ["선상", "갯바위", "방파제"];
export const FISHING_TYPE_ICON: Record<FishingType, string> = { 선상: "🚤", 갯바위: "🪨", 방파제: "🧱" };

export function isFishingType(v: unknown): v is FishingType {
  return FISHING_TYPES.includes(v as FishingType);
}

/** 포인트 추천 요청의 낚시 방식 (말하지 않았으면 "상관없음") */
export type FishingTypePref = FishingType | "상관없음";
/** 포인트 추천 요청의 낚시법 */
export type Technique = "루어" | "찌" | "원투";
export type TechniquePref = Technique | "상관없음";

/** 바다낚시지수 API 구분값(gubun): 방파제도 "갯바위"로 조회 (API에 방파제 구분이 없음) */
export type ApiGubun = "갯바위" | "선상";

/** 요청한 방식으로 조회할 API 구분값 (상관없음이면 둘 다) */
export function gubunsOf(pref: FishingTypePref): ApiGubun[] {
  if (pref === "선상") return ["선상"];
  if (pref === "갯바위" || pref === "방파제") return ["갯바위"];
  return ["갯바위", "선상"];
}

/** 연안(갯바위·방파제) 요청인지 */
export function isShoreRequest(pref: FishingTypePref): boolean {
  return pref === "갯바위" || pref === "방파제";
}

const BOAT_WORDS = ["선상", "외줄", "집어등", "팁런", "타이라바"];
const SHORE_WORDS = ["연안", "갯바위", "방파제", "워킹", "테트라포드", "구멍치기", "쇼어", "민장대", "원투"];
const TECHNIQUE_WORDS: Record<Technique, string[]> = {
  루어: ["루어", "지그", "웜", "에기", "에깅", "지깅", "캐스팅", "타이라바", "미노우", "바이브", "아징", "스푼", "펜슬", "포퍼", "다운샷", "텍사스"],
  찌: ["찌"],
  원투: ["원투"],
};

export type OptionStyle = { boat: boolean; shore: boolean; techniques: Technique[] };

/** 채비·낚시대 한 개의 글자 → 선상/연안 가능 여부 + 낚시법 */
export function classifyOption(text: string): OptionStyle {
  const has = (words: string[]) => words.some((w) => text.includes(w));
  const boat = has(BOAT_WORDS);
  const shore = has(SHORE_WORDS);
  const techniques = (Object.keys(TECHNIQUE_WORDS) as Technique[]).filter((t) => has(TECHNIQUE_WORDS[t]));
  // 선상·연안 낱말이 하나도 없으면 어느 쪽이든 가능한 것으로 봄
  return { boat: boat || !shore, shore: shore || !boat, techniques };
}

/**
 * 이 채비(또는 낚시대)가 요청한 방식·낚시법에 맞는지
 * @param unknownTechniqueFits 낚시법 낱말이 없는 것을 맞는 것으로 볼지
 *   - 채비: false ("선상 우럭 카드채비"는 루어 요청에 맞지 않음)
 *   - 낚시대: true ("쭈꾸미 전용 베이트대"처럼 어종 전용 대는 그 어종의 어떤 낚시법에도 씀)
 */
export function optionFits(
  text: string,
  type: FishingTypePref,
  technique: TechniquePref,
  unknownTechniqueFits = false,
): boolean {
  const s = classifyOption(text);
  if (type === "선상" && !s.boat) return false;
  if (isShoreRequest(type) && !s.shore) return false;
  if (technique === "상관없음") return true;
  if (s.techniques.length === 0) return unknownTechniqueFits;
  return s.techniques.includes(technique);
}

/** 그 어종의 채비(rig.method) 중 요청한 방식·낚시법에 맞는 것이 하나라도 있는지 ("아무 어종" 후보 거르기) */
export function speciesFits(species: Species, type: FishingTypePref, technique: TechniquePref): boolean {
  return splitOptions(species.rig.method).some((m) => optionFits(m, type, technique));
}

/** AI·화면에 넘길 채비 정보 (요청한 방식에 맞는 것만) */
export type FilteredRig = {
  method: string[]; // 채비 — 방식·낚시법 둘 다 맞는 것
  rod: string[]; // 낚시대 — 방식·낚시법 둘 다 맞는 것 (낚시법 낱말이 없는 전용 대는 포함)
  bait: string[]; // 미끼·바늘은 방식(선상/연안)만 봄
  hook: string[];
  tip: string;
};

export function filterRig(species: Species, type: FishingTypePref, technique: TechniquePref): FilteredRig {
  const byType = (text: string) => splitOptions(text).filter((o) => optionFits(o, type, "상관없음"));
  const method = splitOptions(species.rig.method).filter((m) => optionFits(m, type, technique));
  // 요청한 낚시법에 맞는 채비가 하나도 없으면(감성돔 + 루어 등) 미끼·바늘·팁도 다른 낚시법용이라 넘기지 않음
  if (method.length === 0 && technique !== "상관없음") {
    return { method: [], rod: [], bait: [], hook: [], tip: "" };
  }
  return {
    method,
    rod: splitRodOptions(species.rig.rod).filter((r) => optionFits(r, type, technique, true)),
    bait: byType(species.rig.bait),
    hook: byType(species.rig.hook),
    tip: species.rig.tip,
  };
}

/** 화면 표시용: "갯바위·방파제 루어" / "선상" / "" (둘 다 상관없음) */
export function describeStyle(type: FishingTypePref, technique: TechniquePref): string {
  return [type === "상관없음" ? "" : type, technique === "상관없음" ? "" : technique].filter(Boolean).join(" ");
}
