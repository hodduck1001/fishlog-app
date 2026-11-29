// 조과 기록(catches 테이블)을 읽고 쓰는 함수 모음.
// 화면 코드는 Supabase 사용법을 몰라도 이 파일의 함수만 부르면 됩니다.

import { getSupabase } from "@/lib/supabase";
import { isFishingType, type FishingType } from "@/lib/fishing-style";

const TABLE = "catches";
const PHOTO_BUCKET = "catch-photos";

/** catches 테이블의 한 행 (supabase/schema.sql과 똑같은 모양) */
export type Catch = {
  id: string;
  species_id: string; // species.json의 id → 나중에 rarity(희귀도)로 랭킹 확장 가능
  species_name: string;
  caught_at: string; // ISO 날짜 문자열
  lat: number | null;
  lng: number | null;
  region: string | null; // 예전 한 칸짜리 지역명 (호환용으로 계속 "시·도 시·군·구"를 저장)
  province: string | null; // 시·도 (예: 충청남도) — supabase/add-region-parts.sql로 추가
  city: string | null; // 시·군·구 (예: 태안군)
  spot_name: string | null; // 포인트 (예: 비응항, 외연도 남쪽 여) — 갯바위·방파제(또는 방식 미입력) 기록
  // ↓ 4칸은 supabase/add-fishing-details.sql로 추가 (기존 기록은 모두 null)
  fishing_type: FishingType | null; // 낚시 방식: 선상 / 갯바위 / 방파제
  boat_name: string | null; // 선사(배) 이름 — 선상 기록은 포인트 대신 이 칸
  length_cm: number | null; // 최대어 길이(cm)
  size_finger: number | null; // 최대어 크기(지) — 갈치만. 몸통 폭을 손가락 개수로 잰 단위 (cm로 바꾸지 않음)
  count: number; // 마릿수 (1 이상, 기본 1) — supabase/add-count.sql로 추가. 모든 통계는 이 값의 합계로 계산
  weight_g: number | null; // 최대어 무게(g). 길이·무게 모두 선택 입력
  rig: string | null;
  bait: string | null;
  rod: string | null; // 사용 낚시대
  memo: string | null;
  photo_url: string | null;
  ai_confidence: number | null;
  created_at: string;
};

/** 새로 저장할 때 보내는 값 (id, created_at은 DB가 자동으로 채움) */
export type NewCatch = Omit<Catch, "id" | "created_at">;

/** DB 오류를 사용자용 한국어 문구로 바꾸기 */
function toFriendlyError(error: { code?: string; message: string }): Error {
  console.error("[catches] Supabase 오류:", error);
  // PGRST205 / 42P01: 테이블이 없음 → schema.sql을 아직 실행하지 않은 경우
  if (error.code === "PGRST205" || error.code === "42P01") {
    return new Error(
      "catches 테이블이 아직 없어요. Supabase SQL Editor에서 supabase/schema.sql을 먼저 실행해 주세요.",
    );
  }
  // PGRST204: 없는 컬럼에 저장하려 함 → 컬럼 추가 SQL을 아직 실행하지 않은 경우
  if (error.code === "PGRST204") {
    return new Error(
      "DB에 새 칸(무게·지역·마릿수·낚시 방식·낚시대 등)이 아직 없어요. supabase/add-weight.sql, add-region-parts.sql, add-count.sql, add-fishing-details.sql을 SQL Editor에서 실행해 주세요.",
    );
  }
  // 42501: 테이블 권한(GRANT) 또는 정책(RLS)에 막힘
  if (error.code === "42501") {
    return new Error(
      "데이터베이스 접근 권한이 없어요. 최신 supabase/schema.sql을 SQL Editor에서 다시 실행해 주세요.",
    );
  }
  return new Error("데이터베이스와 통신하지 못했어요. 잠시 후 다시 시도해 주세요.");
}

/** 전체 기록 불러오기 (최근에 잡은 순) */
export async function fetchCatches(): Promise<Catch[]> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .order("caught_at", { ascending: false })
    .limit(1000);

  if (error) throw toFriendlyError(error);

  return (data as Catch[]).map(normalize);
}

/** 내가 썼던 채비·미끼·낚시대·선사 이름 (기록 화면 콤보박스의 "내가 쓴 것"용 — 필요한 칸만) */
export type GearRow = Pick<Catch, "species_id" | "city" | "rig" | "bait" | "rod" | "boat_name">;

export async function fetchGearHistory(): Promise<GearRow[]> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("species_id, city, rig, bait, rod, boat_name")
    .order("caught_at", { ascending: false })
    .limit(1000);
  if (error) throw toFriendlyError(error);
  return data as GearRow[];
}

/** numeric 컬럼이 혹시 문자열로 와도 숫자로 맞추고, 아직 없는 컬럼(weight_g, province 등)은 null로 */
function toNumber(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v);
}
function normalize(c: Catch): Catch {
  return {
    ...c,
    length_cm: toNumber(c.length_cm),
    size_finger: toNumber(c.size_finger),
    weight_g: toNumber(c.weight_g),
    count: Math.max(1, Math.round(Number(c.count ?? 1)) || 1), // 칸이 아직 없거나 이상한 값이면 1
    ai_confidence: toNumber(c.ai_confidence),
    province: c.province ?? null,
    city: c.city ?? null,
    spot_name: c.spot_name ?? null,
    fishing_type: isFishingType(c.fishing_type) ? c.fishing_type : null,
    boat_name: c.boat_name ?? null,
    rod: c.rod ?? null,
  };
}

/** 크기(지) 표시: 4 → "4지", 2.5 → "2.5지" */
export function formatFinger(finger: number): string {
  return `${Number(finger.toFixed(1))}지`;
}

/** 무게 표시: 1000g 이상은 "1.2kg"(소수 둘째 자리까지, 끝의 0은 생략), 미만은 "350g" */
export function formatWeight(grams: number): string {
  return grams >= 1000 ? `${Number((grams / 1000).toFixed(2))}kg` : `${Math.round(grams)}g`;
}

/** 카드에 보여줄 크기(최대어): "42cm", "1.2kg", 갈치 "4지", 여러 개면 "4지 · 350g" */
export function formatSize(c: Pick<Catch, "length_cm" | "weight_g" | "size_finger">): string {
  return [
    c.size_finger !== null ? formatFinger(c.size_finger) : null,
    c.length_cm !== null ? `${c.length_cm}cm` : null,
    c.weight_g !== null ? formatWeight(c.weight_g) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 사진을 catch-photos 버킷에 올리고, 누구나 볼 수 있는 공개 URL을 돌려줌 */
export async function uploadCatchPhoto(photo: Blob): Promise<string> {
  // 파일 이름이 겹치지 않게 "시각-랜덤문자.jpg"
  // (crypto.randomUUID는 https가 아닌 휴대폰 테스트 환경에서 없을 수 있어서 사용하지 않음)
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;

  const storage = getSupabase().storage.from(PHOTO_BUCKET);
  const { error } = await storage.upload(path, photo, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (error) {
    console.error("[catches] 사진 업로드 오류:", error);
    throw new Error(
      "사진을 올리지 못했어요. catch-photos 버킷이 만들어졌는지(schema.sql 실행) 확인해 주세요.",
    );
  }

  return storage.getPublicUrl(path).data.publicUrl;
}

/** 새 기록 1건 저장 */
export async function insertCatch(newCatch: NewCatch): Promise<void> {
  const { error } = await getSupabase().from(TABLE).insert(newCatch);
  if (error) throw toFriendlyError(error);
}

/** id로 기록 1건 불러오기 (없으면 null) */
export async function fetchCatchById(id: string): Promise<Catch | null> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    // 22P02: id가 uuid 형식이 아님 (주소를 잘못 입력한 경우) → "없음"으로 처리
    if (error.code === "22P02") return null;
    throw toFriendlyError(error);
  }
  if (!data) return null;
  return normalize(data as Catch);
}

// 정책(RLS)에 막히면 Supabase는 오류 없이 "0건 처리"로 끝남.
// 그래서 처리된 행을 돌려받아(select) 0건이면 권한 문제로 안내합니다.
const NO_PERMISSION = new Error(
  "수정·삭제 권한이 없어요. 최신 supabase/schema.sql을 SQL Editor에서 다시 실행해 주세요.",
);

/** 기록 1건 수정 */
export async function updateCatch(id: string, fields: NewCatch): Promise<void> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .update(fields)
    .eq("id", id)
    .select("id");
  if (error) throw toFriendlyError(error);
  if (!data || data.length === 0) throw NO_PERMISSION;
}

/** 기록 1건 삭제 (사진도 저장소에서 함께 지움) */
export async function deleteCatch(item: Catch): Promise<void> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .delete()
    .eq("id", item.id)
    .select("id");
  if (error) throw toFriendlyError(error);
  if (!data || data.length === 0) throw NO_PERMISSION;

  if (item.photo_url) await deleteCatchPhoto(item.photo_url);
}

/**
 * 공개 URL로 사진 파일 지우기. 기록은 이미 처리됐으니 실패해도 오류를 내지 않음
 * (사진이 저장소에 남을 뿐, 앱 사용에는 지장 없음)
 */
export async function deleteCatchPhoto(photoUrl: string): Promise<void> {
  // ".../storage/v1/object/public/catch-photos/1732...-abc.jpg" → "1732...-abc.jpg"
  const marker = `/${PHOTO_BUCKET}/`;
  const index = photoUrl.indexOf(marker);
  if (index === -1) return;
  const path = decodeURIComponent(photoUrl.slice(index + marker.length));

  const { error } = await getSupabase().storage.from(PHOTO_BUCKET).remove([path]);
  if (error) console.warn("[catches] 사진 삭제 실패(무시):", error);
}
