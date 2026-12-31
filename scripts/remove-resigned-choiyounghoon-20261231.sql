-- 2026-12-31: 퇴사 직원 최영훈 계정 삭제 및 권한 함수 3개 정리
-- 적용: supabase db query --linked -f scripts/remove-resigned-choiyounghoon-20261231.sql

-- 1) 카테고리 분석·행거수 권한 함수에서 최영훈 제거 (황태훈·김민지·이강철·김성경 4명 유지)
CREATE OR REPLACE FUNCTION public.is_logistics_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    select auth.uid() in (
        '46bd11c5-d6a6-4d71-8a3a-1f062c9ca69d'::uuid, -- 황태훈
        '428a5bfc-da1f-41c4-877e-9f6e5c787291'::uuid, -- 김민지
        'd2f87cee-16e9-4811-bfa4-3a3c67aa48bb'::uuid, -- 이강철
        '3f048532-abac-4163-92de-c1bbe858952a'::uuid  -- 김성경
    )
$function$;

REVOKE EXECUTE ON FUNCTION public.is_logistics_user() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_logistics_user() TO authenticated;

-- 2) 매장 업무 관리자 권한 함수에서 최영훈 제거 (황태훈·이강철·김성경 3명 유지)
CREATE OR REPLACE FUNCTION public.is_store_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    select auth.uid() in (
        '46bd11c5-d6a6-4d71-8a3a-1f062c9ca69d'::uuid, -- 황태훈
        'd2f87cee-16e9-4811-bfa4-3a3c67aa48bb'::uuid, -- 이강철
        '3f048532-abac-4163-92de-c1bbe858952a'::uuid  -- 김성경
    )
$function$;

REVOKE EXECUTE ON FUNCTION public.is_store_manager() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_store_manager() TO authenticated;

-- 3) 판매 정정 권한 함수에서 최영훈 제거 (김민지·황태훈 2명 유지)
CREATE OR REPLACE FUNCTION public.is_correction_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    select auth.uid() in (
        '428a5bfc-da1f-41c4-877e-9f6e5c787291'::uuid, -- 김민지
        '46bd11c5-d6a6-4d71-8a3a-1f062c9ca69d'::uuid  -- 황태훈
    )
$function$;

REVOKE EXECUTE ON FUNCTION public.is_correction_user() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_correction_user() TO authenticated;

-- 4) 퇴사자 계정 삭제 (profiles 및 auth.users)
DELETE FROM public.profiles
WHERE id = 'e3781795-f971-4227-9ef3-2cc6d31b358c'::uuid; -- 최영훈

DELETE FROM auth.users
WHERE id = 'e3781795-f971-4227-9ef3-2cc6d31b358c'::uuid; -- 최영훈
