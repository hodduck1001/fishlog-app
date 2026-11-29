-- =====================================================================
-- 낚시 일지에 칸 4개 추가: 갈치 크기(지) · 낚시 방식 · 선사(배) 이름 · 사용 낚시대
-- 사용법: Supabase SQL Editor → New query → 이 파일 전체 붙여넣기 → Run
-- 여러 번 실행해도 안전합니다 (이미 있으면 건너뜀).
--
-- 기존 기록 보호
--  - 새 칸 4개만 추가하고, 기존 기록의 새 칸은 모두 비워 둡니다(null)
--  - 다른 칸은 건드리지 않습니다
-- =====================================================================

-- 1) size_finger: 갈치 크기(지). 몸통 폭을 손가락 개수로 잰 단위 (예: 2, 2.5, 4)
--    0보다 크고 10지 이하, 소수 첫째 자리까지
alter table public.catches
  add column if not exists size_finger numeric(3, 1)
  check (size_finger is null or (size_finger > 0 and size_finger <= 10));

-- 2) fishing_type: 낚시 방식. '선상' / '갯바위' / '방파제' 중 하나 (기존 기록은 비워 둠)
alter table public.catches
  add column if not exists fishing_type text
  check (fishing_type is null or fishing_type in ('선상', '갯바위', '방파제'));

-- 3) boat_name: 선사(배) 이름. 선상 낚시일 때 포인트 칸 대신 씀 (예: 대천 ○○호)
alter table public.catches
  add column if not exists boat_name text;

-- 4) rod: 사용 낚시대 (예: 선상 광어 다운샷대 2.1m)
alter table public.catches
  add column if not exists rod text;

-- 권한(GRANT)은 테이블 단위로 이미 주었으므로 새 칸에도 자동 적용됩니다.

-- 5) Supabase API가 새 칸을 바로 알아보도록 스키마 정보 새로고침
notify pgrst, 'reload schema';

-- 6) 결과 확인: 새 칸 4개가 보이고, 기존 기록은 모두 비어 있어야 함 (채워진 수 = 0)
select
  count(*)            as "기록 수",
  count(size_finger)  as "크기(지) 채워진 수",
  count(fishing_type) as "낚시 방식 채워진 수",
  count(boat_name)    as "선사 이름 채워진 수",
  count(rod)          as "낚시대 채워진 수"
from public.catches;
