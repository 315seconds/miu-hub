-- 2026-12-14: profiles.job_role 추가 (홈 화면 · 하단 탭 직군 단일 기준)
-- 적용 방법 (사용자 확인 후):
--   supabase db query --linked -f scripts/profile-job-role-20261214.sql
--
-- 값 설명:
--   admin       : 관리자 (현황판·리포트·승인·택분실 중심 홈)
--   logistics   : 물류팀 (신규 입고·물류 이동 중심 홈)
--   online      : 온라인팀 (온라인 입고·물건 조회·브랜드/사진·이동 중심 홈)
--   manager     : 매장매니저 (카테고리 분석·물류요청·판매 리포트 중심 홈)
--   store_staff : 매장스탭 (체크리스트·매뉴얼·이동·조회 중심 홈)
--   NULL        : 미지정 (화면이 기존 role·권한 기준으로 자동 판별)

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS job_role text
  CHECK (job_role IS NULL OR job_role IN ('admin', 'logistics', 'online', 'manager', 'store_staff'));

COMMENT ON COLUMN public.profiles.job_role IS '홈 화면·하단 탭 UI 직군 (admin|logistics|online|manager|store_staff)';
