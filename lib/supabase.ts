// Supabase(데이터베이스 + 사진 저장소)에 연결하는 클라이언트를 만드는 파일.
// NEXT_PUBLIC_ 으로 시작하는 환경변수는 브라우저에 공개됩니다.
// anon(publishable) 키는 원래 공개용 키이고, 무엇을 허용할지는 supabase/schema.sql의 정책(RLS)이 정합니다.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client; // 한 번 만든 연결은 재사용

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase 설정이 비어 있어요. .env.local의 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY를 확인해 주세요.",
    );
  }

  // 로그인 기능이 없으므로 세션 저장은 끔
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}
