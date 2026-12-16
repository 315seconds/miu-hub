-- ============================================================================
-- 팝업 셋업 (popup-setup) 테이블 · RLS · RPC · 비공개 스토리지 버킷
-- 적용일: 2026-12-16
-- 권한:
--   - 조회 · 피킹/상차 체크 · 철수 완료 사진 업로드: 로그인 전 직원 (authenticated)
--   - 장소/회차 생성·수정·삭제 · 배치도 편집 · 답사 사진 · 세팅 완료: 관리자 + 매장매니저(job_role='manager')
-- ============================================================================

-- 1. 권한 판별 함수 (관리자 또는 매장매니저)
create or replace function public.is_popup_setup_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and job_role = 'manager'
    );
$$;

revoke all on function public.is_popup_setup_manager() from public, anon;
grant execute on function public.is_popup_setup_manager() to authenticated;

-- 2. 테이블
create table if not exists public.popup_venues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  address text not null default '',
  memo text not null default '',
  photos jsonb not null default '[]'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.popup_sessions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.popup_venues(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  status text not null default '준비중' check (status in ('준비중', '세팅완료', '철수완료')),
  floors jsonb not null default '[]'::jsonb,
  supplies jsonb not null default '[]'::jsonb,
  picking jsonb not null default '{}'::jsonb,
  loading jsonb not null default '{}'::jsonb,
  teardown_photos jsonb not null default '[]'::jsonb,
  notified_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_popup_sessions_venue_start
  on public.popup_sessions (venue_id, start_date desc, created_at desc);

create table if not exists public.popup_settings (
  id integer primary key default 1 check (id = 1),
  categories jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.popup_settings (id, categories)
values (
  1,
  '[
    ["스웻셔츠","#a5c9fb"],["자켓","#ffbc99"],["바람막이","#abdfcb"],["셔츠","#ffe196"],
    ["스웨터","#d4c1f8"],["후드","#f4b4c5"],["긴바지","#99dfeb"],["트랙","#bed89c"],
    ["데님","#98afe3"],["코트","#d9bda6"],["플리스","#f8cb8c"],["가디건","#d7aade"],
    ["반팔/티셔츠","#bef0da"],["반바지","#faaaab"],["원피스/스커트","#bebff9"],
    ["온라인","#cbd5e1"],["WW","#fcd34d"],["미지정","#e5e7eb"]
  ]'::jsonb
)
on conflict (id) do nothing;

-- updated_at 자동 갱신 트리거
create or replace function public.popup_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.popup_touch_updated_at() from public, anon, authenticated;

drop trigger if exists trg_popup_venues_touch on public.popup_venues;
create trigger trg_popup_venues_touch
  before update on public.popup_venues
  for each row execute function public.popup_touch_updated_at();

drop trigger if exists trg_popup_sessions_touch on public.popup_sessions;
create trigger trg_popup_sessions_touch
  before update on public.popup_sessions
  for each row execute function public.popup_touch_updated_at();

drop trigger if exists trg_popup_settings_touch on public.popup_settings;
create trigger trg_popup_settings_touch
  before update on public.popup_settings
  for each row execute function public.popup_touch_updated_at();

-- 3. 테이블 권한 및 RLS
alter table public.popup_venues enable row level security;
alter table public.popup_sessions enable row level security;
alter table public.popup_settings enable row level security;

revoke all on public.popup_venues, public.popup_sessions, public.popup_settings from public, anon, authenticated;
grant select, insert, update, delete on public.popup_venues, public.popup_sessions to authenticated;
grant select, update on public.popup_settings to authenticated;
revoke truncate, references, trigger on public.popup_venues, public.popup_sessions, public.popup_settings from authenticated;

-- popup_venues RLS
drop policy if exists popup_venues_select on public.popup_venues;
create policy popup_venues_select on public.popup_venues
  for select to authenticated using (true);

drop policy if exists popup_venues_insert on public.popup_venues;
create policy popup_venues_insert on public.popup_venues
  for insert to authenticated with check (public.is_popup_setup_manager());

drop policy if exists popup_venues_update on public.popup_venues;
create policy popup_venues_update on public.popup_venues
  for update to authenticated
  using (public.is_popup_setup_manager())
  with check (public.is_popup_setup_manager());

drop policy if exists popup_venues_delete on public.popup_venues;
create policy popup_venues_delete on public.popup_venues
  for delete to authenticated using (public.is_popup_setup_manager());

-- popup_sessions RLS (직접 쓰기는 관리자/매니저만; 전 직원 체크/철수사진은 전용 RPC)
drop policy if exists popup_sessions_select on public.popup_sessions;
create policy popup_sessions_select on public.popup_sessions
  for select to authenticated using (true);

drop policy if exists popup_sessions_insert on public.popup_sessions;
create policy popup_sessions_insert on public.popup_sessions
  for insert to authenticated with check (public.is_popup_setup_manager());

drop policy if exists popup_sessions_update on public.popup_sessions;
create policy popup_sessions_update on public.popup_sessions
  for update to authenticated
  using (public.is_popup_setup_manager())
  with check (public.is_popup_setup_manager());

drop policy if exists popup_sessions_delete on public.popup_sessions;
create policy popup_sessions_delete on public.popup_sessions
  for delete to authenticated using (public.is_popup_setup_manager());

-- popup_settings RLS
drop policy if exists popup_settings_select on public.popup_settings;
create policy popup_settings_select on public.popup_settings
  for select to authenticated using (true);

drop policy if exists popup_settings_update on public.popup_settings;
create policy popup_settings_update on public.popup_settings
  for update to authenticated
  using (public.is_popup_setup_manager())
  with check (public.is_popup_setup_manager());

-- 4. 전 직원용 RPC (피킹/상차 체크, 철수 완료 사진 등록)
create or replace function public.popup_session_set_check(
  p_session_id uuid,
  p_kind text,
  p_key text,
  p_checked boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_now text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if p_kind not in ('picking', 'loading') then
    raise exception '잘못된 체크 유형입니다.';
  end if;
  if p_key is null or char_length(trim(p_key)) = 0 or char_length(p_key) > 120 then
    raise exception '잘못된 항목 키입니다.';
  end if;

  select coalesce(nullif(trim(name), ''), '직원') into v_name
  from public.profiles where id = auth.uid();

  if p_kind = 'picking' then
    update public.popup_sessions
    set picking = case
      when p_checked then jsonb_set(coalesce(picking, '{}'::jsonb), array[p_key], jsonb_build_object('at', v_now, 'by', v_name), true)
      else coalesce(picking, '{}'::jsonb) - p_key
    end
    where id = p_session_id
    returning picking into v_result;
  else
    update public.popup_sessions
    set loading = case
      when p_checked then jsonb_set(coalesce(loading, '{}'::jsonb), array[p_key], jsonb_build_object('at', v_now, 'by', v_name), true)
      else coalesce(loading, '{}'::jsonb) - p_key
    end
    where id = p_session_id
    returning loading into v_result;
  end if;

  if v_result is null then
    raise exception '팝업 회차를 찾을 수 없습니다.';
  end if;
  return v_result;
end;
$$;

revoke all on function public.popup_session_set_check(uuid, text, text, boolean) from public, anon;
grant execute on function public.popup_session_set_check(uuid, text, text, boolean) to authenticated;

create or replace function public.popup_session_add_teardown_photo(
  p_session_id uuid,
  p_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_photos jsonb;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if p_path is null or p_path !~ '^teardown/[a-zA-Z0-9._/-]+$' or position('..' in p_path) > 0 then
    raise exception '잘못된 사진 경로입니다.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'popup-plans' and name = p_path
  ) then
    raise exception '업로드된 사진 파일을 찾을 수 없습니다.';
  end if;

  update public.popup_sessions
  set teardown_photos = coalesce(teardown_photos, '[]'::jsonb) || to_jsonb(p_path)
  where id = p_session_id
  returning teardown_photos into v_photos;

  if v_photos is null then
    raise exception '팝업 회차를 찾을 수 없습니다.';
  end if;
  return v_photos;
end;
$$;

revoke all on function public.popup_session_add_teardown_photo(uuid, text) from public, anon;
grant execute on function public.popup_session_add_teardown_photo(uuid, text) to authenticated;

-- 5. 비공개 스토리지 버킷 (popup-plans)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'popup-plans',
  'popup-plans',
  false,
  15728640,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 15728640,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists popup_plans_select on storage.objects;
create policy popup_plans_select on storage.objects
  for select to authenticated
  using (bucket_id = 'popup-plans');

drop policy if exists popup_plans_insert_manager on storage.objects;
create policy popup_plans_insert_manager on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'popup-plans'
    and (
      (name like 'teardown/%')
      or public.is_popup_setup_manager()
    )
  );

drop policy if exists popup_plans_delete_manager on storage.objects;
create policy popup_plans_delete_manager on storage.objects
  for delete to authenticated
  using (bucket_id = 'popup-plans' and public.is_popup_setup_manager());
