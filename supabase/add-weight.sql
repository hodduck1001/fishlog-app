-- =====================================================================
-- 낚시 일지에 무게(g) 컬럼 추가
-- 사용법: Supabase SQL Editor → New query → 이 파일 전체 붙여넣기 → Run
-- 여러 번 실행해도 안전합니다 (이미 있으면 건너뜀).
-- =====================================================================

-- weight_g: 무게(그램). 선택 입력이라 비어 있어도 됨(null).
-- 0보다 크고 1톤(1,000,000g) 미만만 허용
alter table public.catches
  add column if not exists weight_g numeric(8, 1)
  check (weight_g is null or (weight_g > 0 and weight_g < 1000000));

-- 권한(GRANT)은 테이블 단위로 이미 주었으므로 새 컬럼에도 자동 적용됩니다.

-- Supabase API가 새 컬럼을 바로 알아보도록 스키마 정보 새로고침
notify pgrst, 'reload schema';
