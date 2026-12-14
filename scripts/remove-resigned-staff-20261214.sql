-- 2026-12-14: 퇴사 직원 3명(전예진·정경환·천현수) 계정 삭제 및 is_store_staff() 정리
-- 적용: supabase db query --linked -f scripts/remove-resigned-staff-20261214.sql

-- 1) 매장스탭 권한 함수에서 퇴사자 3명 제거 (재직자: 전수지·신선규·이의진 3명 유지)
CREATE OR REPLACE FUNCTION public.is_store_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    select auth.uid() in (
        '73630cc7-b03a-4eed-8b36-be0962209b3d'::uuid, -- 전수지
        '9ee290f6-1ca8-4dcb-8cd4-152ff98dbdb2'::uuid, -- 신선규
        '582b1068-4333-41d7-ac38-88ff4429522d'::uuid  -- 이의진
    )
$function$;

REVOKE EXECUTE ON FUNCTION public.is_store_staff() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_store_staff() TO authenticated;

-- 2) 퇴사자 3명 계정 삭제 (profiles 및 auth.users)
DELETE FROM public.profiles
WHERE id IN (
    '0e536dd2-29b6-4e0f-bae0-087abdb1e518'::uuid, -- 전예진
    '8b059176-454b-4a07-b067-1449c04a31d1'::uuid, -- 정경환
    '60cc2609-1d88-4e28-b6f6-83de357eb193'::uuid  -- 천현수
);

DELETE FROM auth.users
WHERE id IN (
    '0e536dd2-29b6-4e0f-bae0-087abdb1e518'::uuid, -- 전예진
    '8b059176-454b-4a07-b067-1449c04a31d1'::uuid, -- 정경환
    '60cc2609-1d88-4e28-b6f6-83de357eb193'::uuid  -- 천현수
);
