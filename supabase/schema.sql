-- =====================================================================
-- 피쉬로그 기능 3: 낚시 일지(catches) 테이블 + 사진 저장소(catch-photos)
-- 사용법: Supabase 대시보드 → SQL Editor → New query → 이 파일 전체 붙여넣기 → Run
-- 여러 번 실행해도 안전하도록(이미 있으면 건너뛰도록) 작성했습니다.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. catches 테이블 (조과 기록 1건 = 1행)
-- ---------------------------------------------------------------------
create table if not exists public.catches (
  id            uuid primary key default gen_random_uuid(),
  species_id    text not null,          -- species.json의 id (예: 'flatfish')
  species_name  text not null,          -- 저장 시점의 한글 이름 (예: '넙치')
  caught_at     timestamptz not null,   -- 잡은 날짜·시각 (사진 EXIF 또는 직접 입력)
  lat           double precision,       -- 위도 (사진 GPS가 없으면 null)
  lng           double precision,       -- 경도
  region        text,                   -- 지역명 (예: '충청남도 태안군')
  length_cm     numeric(5, 1)
                check (length_cm is null or (length_cm > 0 and length_cm < 1000)),
  weight_g      numeric(8, 1)           -- 무게(g). 문어·주꾸미 등은 길이 대신 무게로 기록
                check (weight_g is null or (weight_g > 0 and weight_g < 1000000)),
  rig           text,                   -- 사용 채비
  bait          text,                   -- 사용 미끼
  memo          text,
  photo_url     text,                   -- catch-photos 버킷에 올린 사진의 공개 URL
  ai_confidence real
                check (ai_confidence is null or (ai_confidence >= 0 and ai_confidence <= 1)),
  created_at    timestamptz not null default now()
);

-- (이미 만든 테이블에 weight_g를 추가할 때는 supabase/add-weight.sql을 실행)
alter table public.catches
  add column if not exists weight_g numeric(8, 1)
  check (weight_g is null or (weight_g > 0 and weight_g < 1000000));

-- 일지 화면은 '최근에 잡은 순'으로 읽으므로 정렬용 인덱스
create index if not exists catches_caught_at_idx on public.catches (caught_at desc);

-- [나중에 랭킹 기능 확장용 메모]
-- 희귀도(rarity)는 이 테이블에 복사하지 않습니다. species_id만 저장해 두면
-- 앱에서 species.json의 rarity를 찾아 점수를 계산할 수 있습니다.
-- 로그인 기능을 붙일 때는 user_id uuid 컬럼을 추가하면 됩니다.


-- ---------------------------------------------------------------------
-- 2. 접근 정책 (RLS: Row Level Security)
-- ---------------------------------------------------------------------
-- ⚠️ 데모용 정책입니다. 보안상 한계:
--  - 로그인이 없으므로 anon 키를 가진 "누구나" 모든 기록을 읽고, 새 기록을 쓸 수 있습니다.
--    anon 키는 브라우저 코드에 들어가므로 사실상 공개된 키입니다.
--  - 즉, 다른 사람이 가짜 기록을 대량으로 넣거나 내 기록(위도·경도 = 나만의 포인트!)을
--    읽어갈 수 있습니다.
--  - 일지 수정·삭제 기능을 위해 수정(update)·삭제(delete)도 열었습니다.
--    → 누구나 남의 기록을 고치거나 지울 수도 있다는 뜻입니다. (데모에서만 허용)
--  - 실제 서비스에서는 Supabase Auth로 로그인을 붙이고 user_id 컬럼을 추가한 뒤
--    "auth.uid() = user_id 인 행만 읽기/쓰기"로 정책을 바꿔야 합니다.
alter table public.catches enable row level security;

-- (1단계) 테이블 접근 권한: anon 역할이 이 테이블을 "읽기·추가"할 수 있게 허용
--   최근 Supabase는 SQL로 만든 새 테이블에 자동으로 권한을 주지 않으므로 직접 GRANT 필요.
--   (권한이 없으면 'permission denied for table catches' 오류)
grant select, insert, update, delete on public.catches to anon;

-- (2단계) 행 단위 정책(RLS): 권한이 있어도, 어떤 행을 읽고 쓸 수 있는지는 정책이 결정

drop policy if exists "demo: anon can read catches" on public.catches;
create policy "demo: anon can read catches"
  on public.catches for select
  to anon
  using (true);

drop policy if exists "demo: anon can insert catches" on public.catches;
create policy "demo: anon can insert catches"
  on public.catches for insert
  to anon
  with check (true);

drop policy if exists "demo: anon can update catches" on public.catches;
create policy "demo: anon can update catches"
  on public.catches for update
  to anon
  using (true)
  with check (true);

drop policy if exists "demo: anon can delete catches" on public.catches;
create policy "demo: anon can delete catches"
  on public.catches for delete
  to anon
  using (true);


-- ---------------------------------------------------------------------
-- 3. 사진 저장소 버킷 (catch-photos)
-- ---------------------------------------------------------------------
-- public = true → 사진 URL만 알면 누구나 볼 수 있음 (img 태그로 바로 표시하기 위함)
-- 5MB 제한, JPEG만 허용 (앱이 업로드 전에 1024px JPEG로 줄여서 보냄)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catch-photos', 'catch-photos', true, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- ⚠️ 데모용: anon이 이 버킷에 사진을 올리고, 기록을 지울 때 사진도 지울 수 있게 허용 (덮어쓰기는 불가)
--    한계: 누구나 용량을 채우거나 남의 사진을 지울 수 있음. 실제 서비스에서는 로그인 사용자만,
--    자기 폴더(예: {user_id}/...)에만 올리고 지우도록 바꿔야 합니다.
--    (Supabase Storage는 파일을 지울 때 select + delete 정책이 둘 다 필요)
drop policy if exists "demo: anon can upload catch photos" on storage.objects;
create policy "demo: anon can upload catch photos"
  on storage.objects for insert
  to anon
  with check (bucket_id = 'catch-photos');

drop policy if exists "demo: anon can read catch photos" on storage.objects;
create policy "demo: anon can read catch photos"
  on storage.objects for select
  to anon
  using (bucket_id = 'catch-photos');

drop policy if exists "demo: anon can delete catch photos" on storage.objects;
create policy "demo: anon can delete catch photos"
  on storage.objects for delete
  to anon
  using (bucket_id = 'catch-photos');
