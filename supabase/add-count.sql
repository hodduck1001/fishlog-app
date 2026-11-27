-- =====================================================================
-- 낚시 일지에 마릿수(count) 칸 추가
-- 사용법: Supabase SQL Editor → New query → 이 파일 전체 붙여넣기 → Run
-- 여러 번 실행해도 안전합니다 (이미 있으면 건너뜀).
--
-- 기존 기록 보호
--  - not null + 기본값 1 로 추가하면, 이미 있는 기록은 모두 1(한 마리)로 채워집니다
--  - 다른 칸은 건드리지 않습니다
-- =====================================================================

-- 1) count: 이 기록의 마릿수 (같은 어종을 한 번에 여러 마리 잡았을 때). 1 이상의 정수
alter table public.catches
  add column if not exists count integer not null default 1
  check (count >= 1);

-- 2) 혹시 비어 있는 값이 있으면 1로 (위에서 기본값으로 채워지지만 한 번 더 확인)
update public.catches set count = 1 where count is null;

-- 3) Supabase API가 새 칸을 바로 알아보도록 스키마 정보 새로고침
notify pgrst, 'reload schema';

-- 4) 결과 확인: 전체 기록 수와 마릿수 합계가 같아야 함 (기존 기록은 모두 1)
select count(*) as "기록 수", sum(count) as "마릿수 합계", min(count) as "최소", max(count) as "최대"
from public.catches;
