-- 2026-12-31: 김민지 매장 매니저 전환 (is_store_manager() 추가 + profiles.job_role = 'manager')
-- 적용: supabase db query --linked -f scripts/promote-kimminji-manager-20261231.sql

-- 1) 매장 업무 관리자 권한 함수에 김민지 추가 (황태훈·김민지·이강철·김성경 4명)
CREATE OR REPLACE FUNCTION public.is_store_manager()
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

REVOKE EXECUTE ON FUNCTION public.is_store_manager() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_store_manager() TO authenticated;

-- 2) 김민지 직군을 online -> manager로 변경 (role='admin' 유지)
UPDATE public.profiles
SET job_role = 'manager'
WHERE id = '428a5bfc-da1f-41c4-877e-9f6e5c787291'::uuid;
