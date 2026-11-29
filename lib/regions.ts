// 시·도 / 시·군·구 목록(data/regions.json)과 지역 이름 다루기 (서버·화면 공용)
//  - 기록 화면: 시·도 → 시·군·구 드롭다운 + 포인트 직접 입력
//  - 사진 GPS 자동 선택: 카카오 좌표→행정구역 결과(/api/region)를 목록 이름으로 맞추기
//  - 예전 기록: region 한 칸("전라북도 군산 비응항")을 시·도/시·군·구/포인트로 나누기
//    (supabase/add-region-parts.sql의 마이그레이션과 같은 규칙)

import data from "@/data/regions.json";

export type Province = { name: string; aliases: string[]; cities: string[] };

export const PROVINCES: Province[] = (data as { provinces: Province[] }).provinces;

/** 일반구가 있는 시 (예전 기록 "포항시 남구"의 "남구"는 포인트가 아니라 일반구) */
const CITIES_WITH_DISTRICTS: string[] = (data as { citiesWithDistricts: string[] }).citiesWithDistricts;

/** 그 시·도의 시·군·구 목록 */
export function citiesOf(province: string): string[] {
  return PROVINCES.find((p) => p.name === province)?.cities ?? [];
}

/** 시·도 이름 맞추기: 정식 이름 또는 예전 이름·줄임말("전라북도", "충남", "제주도") → 지금 이름 */
export function normalizeProvince(name: string): string | null {
  const n = name.trim();
  return PROVINCES.find((p) => p.name === n || p.aliases.includes(n))?.name ?? null;
}

/** "군산시" → "군산" */
function stemOf(city: string): string {
  return city.replace(/(시|군|구)$/, "");
}

/**
 * 낱말 하나를 그 시·도의 시·군·구로 맞추기
 *  - "태안군" / "군산"(시·군·구를 뺀 이름) → exact
 *  - "평택항"처럼 이름(2글자 이상)으로 시작하는 낱말 → prefix (그 낱말은 포인트 이름으로도 씀)
 */
function matchCity(province: string, word: string): { city: string; exact: boolean } | null {
  const cities = citiesOf(province);
  const exact = cities.find((c) => c === word) ?? cities.find((c) => stemOf(c) === word);
  if (exact) return { city: exact, exact: true };
  const prefix = cities
    .filter((c) => stemOf(c).length >= 2 && word.startsWith(stemOf(c)))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? { city: prefix, exact: false } : null;
}

export type RegionParts = { province: string | null; city: string | null; spot: string | null };

/**
 * 예전 지역 글자 → 시·도 / 시·군·구 / 포인트
 *  "충청남도 태안군"        → 충청남도 / 태안군 / -
 *  "전라북도 군산 비응항"    → 전북특별자치도 / 군산시 / 비응항
 *  "경기도 평택항"          → 경기도 / 평택시 / 평택항
 *  "제주도 인근 바다"        → 제주특별자치도 / - / 인근 바다
 *  "경상북도 포항시 남구"    → 경상북도 / 포항시 / -  (일반구는 건너뜀)
 *  "태안 신진도"            → 충청남도 / 태안군 / 신진도  (시·도 없이 써도 전국에서 하나로 정해지면)
 */
export function splitRegionText(text: string | null): RegionParts {
  const t = (text ?? "").trim().replace(/\s+/g, " ");
  if (!t) return { province: null, city: null, spot: null };
  const words = t.split(" ");
  const join = (ws: string[]) => (ws.length > 0 ? ws.join(" ") : null);

  const province = normalizeProvince(words[0]);
  if (province) {
    const m = words[1] ? matchCity(province, words[1]) : null;
    if (!m) return { province, city: null, spot: join(words.slice(1)) };
    if (!m.exact) return { province, city: m.city, spot: join(words.slice(1)) };
    const skipDistrict = CITIES_WITH_DISTRICTS.includes(m.city) && /구$/.test(words[2] ?? "");
    return { province, city: m.city, spot: join(words.slice(skipDistrict ? 3 : 2)) };
  }

  // 시·도 없이 시·군·구부터 쓴 경우: 전국에서 하나로만 정해질 때만
  const hits = PROVINCES.flatMap((p) => {
    const m = matchCity(p.name, words[0]);
    return m ? [{ province: p.name, ...m }] : [];
  });
  if (hits.length === 1) {
    const h = hits[0];
    return { province: h.province, city: h.city, spot: join(words.slice(h.exact ? 1 : 0)) };
  }
  return { province: null, city: null, spot: t };
}

/** 카카오 행정구역 이름 → 목록 이름 ("포항시 남구" → "포항시", 세종처럼 시·군·구가 비면 "세종시") */
export function cityFromKakao(province: string, depth2: string): string | null {
  const first = depth2.trim().split(" ")[0];
  const cities = citiesOf(province);
  if (first && cities.includes(first)) return first;
  if (!first && cities.length === 1) return cities[0];
  return null;
}

/**
 * 화면 표시용: "비응항 · 군산시" / "군산시" / "전북특별자치도" (아무것도 없으면 예전 region 그대로)
 * 선상 기록은 포인트 대신 선사(배) 이름: "○○호 · 태안군"
 */
export function formatPlace(c: {
  province: string | null;
  city: string | null;
  spot_name: string | null;
  boat_name?: string | null;
  region: string | null;
}): string | null {
  const area = c.city ?? c.province;
  const name = c.spot_name ?? c.boat_name ?? null;
  if (name && area) return `${name} · ${area}`;
  return name ?? area ?? c.region;
}
