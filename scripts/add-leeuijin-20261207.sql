-- 신규 매장 직원 이의진 설정 (전수지와 같은 설정: role=employee, is_handler=true, 매장 업무 직원)
-- 적용: supabase db query --linked -f scripts/add-leeuijin-20261207.sql
--
-- 프로필: 이름 "이의진". Auth 사용자는 Auth Admin API로 먼저 만들어 profiles 행이 있어야 한다.
-- is_store_staff()에 id 추가. create or replace는 기존 grant를 유지한다.
--   이의진 = 582b1068-4333-41d7-ac38-88ff4429522d (profiles.id 고정)

update public.profiles set name = '이의진', role = 'employee', is_handler = true
where id = '582b1068-4333-41d7-ac38-88ff4429522d';

create or replace function public.is_store_staff()
returns boolean
language sql stable security definer set search_path = public as $$
    select auth.uid() in (
        '73630cc7-b03a-4eed-8b36-be0962209b3d'::uuid,
        '60cc2609-1d88-4e28-b6f6-83de357eb193'::uuid,
        '8b059176-454b-4a07-b067-1449c04a31d1'::uuid,
        '0e536dd2-29b6-4e0f-bae0-087abdb1e518'::uuid,
        '9ee290f6-1ca8-4dcb-8cd4-152ff98dbdb2'::uuid,
        '582b1068-4333-41d7-ac38-88ff4429522d'::uuid
    )
$$;
