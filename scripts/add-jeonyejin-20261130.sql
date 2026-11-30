-- 신규 매장 직원 전예진 설정 (전수지와 같은 설정: role=employee, is_handler=true, 매장 업무 직원)
-- 적용: supabase db query --linked -f scripts/add-jeonyejin-20261130.sql
--
-- 프로필: 이름 "전예진". Auth 사용자는 대시보드/Admin API로 먼저 만들어 profiles 행이 있어야 한다.
-- is_store_staff()에 id 추가. create or replace는 기존 grant를 유지한다.
--   전예진 = 0e536dd2-29b6-4e0f-bae0-087abdb1e518 (profiles.id 고정)

update public.profiles set name = '전예진', role = 'employee', is_handler = true
where id = '0e536dd2-29b6-4e0f-bae0-087abdb1e518';

create or replace function public.is_store_staff()
returns boolean
language sql stable security definer set search_path = public as $$
    select auth.uid() in (
        '73630cc7-b03a-4eed-8b36-be0962209b3d'::uuid,
        '60cc2609-1d88-4e28-b6f6-83de357eb193'::uuid,
        '8b059176-454b-4a07-b067-1449c04a31d1'::uuid,
        '0e536dd2-29b6-4e0f-bae0-087abdb1e518'::uuid
    )
$$;
