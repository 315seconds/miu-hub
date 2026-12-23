begin;

create table public.move_sort_plans (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  from_location text not null,
  default_destination text not null,
  destinations jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  created_by text not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz, completed_by text, notes text
);

create table public.move_sort_targets (
  plan_id uuid not null references public.move_sort_plans(id) on delete cascade,
  barcode text not null, target_location text not null, reason text,
  primary key (plan_id, barcode)
);

create table public.move_sort_scans (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.move_sort_plans(id) on delete cascade,
  barcode text not null, target_location text,
  is_exception boolean not null default false, exception_reason text,
  product_name text not null default '', category text not null default '',
  price text not null default '', current_location text not null default '',
  scanned_by text not null, scanned_at timestamptz not null default now(),
  submitted_session_id uuid references public.move_sessions(id), submitted_at timestamptz,
  unique (plan_id, barcode)
);

alter table public.move_sort_plans enable row level security;
create policy sort_read on public.move_sort_plans for select to authenticated using (true);
alter table public.move_sort_targets enable row level security;
create policy sort_read on public.move_sort_targets for select to authenticated using (true);
alter table public.move_sort_scans enable row level security;
create policy sort_read on public.move_sort_scans for select to authenticated using (true);
revoke all on public.move_sort_plans, public.move_sort_targets, public.move_sort_scans from public, anon, authenticated;
grant select on public.move_sort_plans, public.move_sort_targets, public.move_sort_scans to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.move_sort_scans;
exception when duplicate_object then null;
end $$;

create or replace function public.move_sort_create_plan(
  p_title text, p_from_location text, p_default_destination text,
  p_destinations jsonb, p_targets jsonb, p_notes text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_name text; v_id uuid;
begin
  if auth.role() = 'service_role' then
    v_name := 'system';
  elsif public.is_admin() then
    select nullif(btrim(name),'') into v_name from public.profiles where id = auth.uid();
  end if;
  if v_name is null then raise exception '이름이 등록된 관리자만 생성할 수 있습니다.'; end if;

  p_from_location := btrim(p_from_location);
  p_default_destination := btrim(p_default_destination);
  if nullif(btrim(p_title),'') is null or nullif(p_from_location,'') is null
     or nullif(p_default_destination,'') is null or p_from_location = p_default_destination then
    raise exception '제목과 서로 다른 출발지, 기본 목적지를 입력하세요.';
  end if;
  insert into public.move_sort_plans(title, from_location, default_destination, destinations, created_by, notes)
  values (btrim(p_title), p_from_location, p_default_destination, coalesce(p_destinations,'[]'), v_name, p_notes)
  returning id into v_id;

  insert into public.move_sort_targets(plan_id, barcode, target_location, reason)
  select distinct on (upper(btrim(t->>'barcode'))) v_id, upper(btrim(t->>'barcode')),
         btrim(t->>'target_location'), nullif(btrim(t->>'reason'),'')
  from jsonb_array_elements(p_targets) with ordinality as x(t, n)
  where btrim(t->>'barcode') <> ''
  order by upper(btrim(t->>'barcode')), n;

  if exists (
    select 1 from (
      select p_default_destination as dest union
      select target_location from public.move_sort_targets where plan_id = v_id
    ) d where dest = p_from_location or not exists (
      select from public.locations where name = dest and is_active
    )
  ) then raise exception '목적지는 출발지와 다른 활성 위치여야 합니다.'; end if;
  return v_id;
end $$;

-- 스캔·수정·삭제는 공유 잠금, 제출·취소는 배타 잠금으로 같은 분류표의 제출 범위를 고정한다.
create or replace function public.move_sort_scan(p_plan_id uuid, p_barcode text, p_override_target text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text; v_plan public.move_sort_plans; v_item public.inventory_items;
  v_scan public.move_sort_scans; v_reason text; v_target text;
begin
  select nullif(btrim(name),'') into v_name from public.profiles where id = auth.uid();
  if v_name is null then raise exception '로그인과 계정 이름을 확인하세요.'; end if;
  select * into v_plan from public.move_sort_plans where id = p_plan_id and status = 'active' for share;
  if not found then raise exception '진행 중인 분류표가 아닙니다.'; end if;
  p_barcode := upper(btrim(p_barcode));
  if nullif(p_barcode,'') is null then raise exception '바코드를 입력하세요.'; end if;

  select * into v_item from public.inventory_items where barcode = p_barcode;
  if not found then v_reason := '재고에 없는 바코드';
  elsif v_item.status = 'sold' then v_reason := '이미 판매된 상품';
  elsif v_item.status = 'disposed' then v_reason := '폐기 처리된 상품';
  else
    v_target := coalesce(nullif(btrim(p_override_target),''),
      (select target_location from public.move_sort_targets where plan_id = p_plan_id and barcode = p_barcode),
      v_plan.default_destination);
    if v_target = v_plan.from_location or not exists (
      select from public.locations where name = v_target and is_active
    ) then raise exception '목적지를 확인하세요.'; end if;
  end if;

  begin
    insert into public.move_sort_scans(plan_id, barcode, target_location, is_exception, exception_reason,
      product_name, category, price, current_location, scanned_by)
    values (p_plan_id, p_barcode, v_target, v_reason is not null, v_reason,
      coalesce(v_item.product_name,''), coalesce(v_item.category,''), coalesce(v_item.price::text,''),
      coalesce(v_item.location,''), v_name)
    returning * into v_scan;
  exception when unique_violation then
    select * into strict v_scan from public.move_sort_scans where plan_id = p_plan_id and barcode = p_barcode;
    return jsonb_build_object('status','duplicate','existing',to_jsonb(v_scan));
  end;
  return jsonb_build_object('status','ok','scan',to_jsonb(v_scan),'different_location',
    not v_scan.is_exception and v_scan.current_location not in ('',v_plan.from_location));
end $$;

create or replace function public.move_sort_update_target(p_scan_id uuid, p_target_location text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_name text; v_from text; v_scan public.move_sort_scans;
begin
  select nullif(btrim(name),'') into v_name from public.profiles where id = auth.uid();
  if v_name is null then raise exception '로그인과 계정 이름을 확인하세요.'; end if;
  select from_location into v_from from public.move_sort_plans
  where id = (select plan_id from public.move_sort_scans where id = p_scan_id) and status = 'active' for share;
  p_target_location := btrim(p_target_location);
  if v_from is null or v_from = p_target_location or not exists (
    select from public.locations where name = p_target_location and is_active
  ) then raise exception '분류표와 목적지를 확인하세요.'; end if;
  update public.move_sort_scans set target_location = p_target_location
  where id = p_scan_id and submitted_session_id is null and not is_exception returning * into v_scan;
  if not found then raise exception '변경할 수 없는 스캔입니다.'; end if;
  return to_jsonb(v_scan);
end $$;

create or replace function public.move_sort_delete_scan(p_scan_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select nullif(btrim(name),'') into v_name from public.profiles where id = auth.uid();
  if v_name is null then raise exception '로그인과 계정 이름을 확인하세요.'; end if;
  perform 1 from public.move_sort_plans
  where id = (select plan_id from public.move_sort_scans where id = p_scan_id) for share;
  delete from public.move_sort_scans where id = p_scan_id and submitted_session_id is null;
  return found;
end $$;

create or replace function public.move_sort_submit(p_plan_id uuid, p_mark_complete boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text; v_from text; v_target text; v_sid uuid; v_count int; v_total int := 0;
  v_exceptions int; v_sessions jsonb := '[]';
begin
  select nullif(btrim(name),'') into v_name from public.profiles where id = auth.uid();
  if v_name is null then raise exception '로그인과 계정 이름을 확인하세요.'; end if;
  perform pg_advisory_xact_lock(hashtext('move_sort_submit:' || p_plan_id::text));
  select from_location into v_from from public.move_sort_plans
  where id = p_plan_id and status = 'active' for update;
  if not found then raise exception '진행 중인 분류표가 아닙니다.'; end if;
  for v_target in
    select distinct target_location from public.move_sort_scans
    where plan_id = p_plan_id and submitted_session_id is null and not is_exception
      and target_location is not null and target_location <> v_from order by target_location
  loop
    insert into public.move_sessions(session_date, from_location, to_location, status, created_by)
    values ((now() at time zone 'Asia/Seoul')::date, v_from, v_target, 'pending', v_name) returning id into v_sid;

    with moved as (
      update public.move_sort_scans set submitted_session_id = v_sid, submitted_at = now()
      where plan_id = p_plan_id and submitted_session_id is null and not is_exception and target_location = v_target
      returning *
    )
    insert into public.session_items(session_id, barcode, product_name, category, price, current_location,
      scanned_by, is_submitted, is_error)
    select v_sid, barcode, product_name, category, price, current_location, scanned_by, true, false from moved;
    get diagnostics v_count = row_count;
    v_total := v_total + v_count;
    v_sessions := v_sessions || jsonb_build_object('session_id',v_sid,'to_location',v_target,'count',v_count);
  end loop;
  if v_total = 0 then raise exception '제출할 정상 스캔 항목이 없습니다.' using errcode = 'P0001'; end if;
  select count(*) into v_exceptions from public.move_sort_scans where plan_id = p_plan_id and is_exception;
  if p_mark_complete then
    update public.move_sort_plans set status = 'completed', completed_at = now(), completed_by = v_name where id = p_plan_id;
  end if;
  return jsonb_build_object('submitted_total',v_total,'exception_cnt',v_exceptions,'sessions',v_sessions);
end $$;

create or replace function public.move_sort_cancel_plan(p_plan_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() is not true then raise exception '관리자만 취소할 수 있습니다.'; end if;
  update public.move_sort_plans set status = 'cancelled' where id = p_plan_id and status = 'active';
  if not found then raise exception '진행 중인 분류표가 아닙니다.'; end if;
end $$;

revoke all on function public.move_sort_create_plan(text,text,text,jsonb,jsonb,text) from public, anon;
grant execute on function public.move_sort_create_plan(text,text,text,jsonb,jsonb,text) to authenticated, service_role;
revoke all on function public.move_sort_scan(uuid,text,text) from public, anon;
grant execute on function public.move_sort_scan(uuid,text,text) to authenticated;
revoke all on function public.move_sort_update_target(uuid,text) from public, anon;
grant execute on function public.move_sort_update_target(uuid,text) to authenticated;
revoke all on function public.move_sort_delete_scan(uuid) from public, anon;
grant execute on function public.move_sort_delete_scan(uuid) to authenticated;
revoke all on function public.move_sort_submit(uuid,boolean) from public, anon;
grant execute on function public.move_sort_submit(uuid,boolean) to authenticated;
revoke all on function public.move_sort_cancel_plan(uuid) from public, anon;
grant execute on function public.move_sort_cancel_plan(uuid) to authenticated;
commit;
