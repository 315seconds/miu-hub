-- locations.store_profile은 sales-report-insights-20261222.sql에서 추가한다.
begin;

create table if not exists public.report_generation_queue (
  id uuid primary key default gen_random_uuid(),
  store text not null,
  start_date date not null,
  end_date date not null,
  kiosks text[],
  location text,
  input_qty integer,
  status text not null default 'pending' check (status in ('pending','running','done','failed')),
  report_id uuid,
  error_message text,
  requested_by text not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create unique index if not exists report_generation_queue_active_store
  on public.report_generation_queue (store) where status in ('pending','running');

alter table public.report_generation_queue enable row level security;
drop policy if exists report_queue_read on public.report_generation_queue;
create policy report_queue_read on public.report_generation_queue
  for select to authenticated using (true);
revoke all on table public.report_generation_queue from public, anon;
revoke insert, update, delete on table public.report_generation_queue from authenticated;
revoke truncate, references, trigger on table public.report_generation_queue from authenticated;
grant select on table public.report_generation_queue to authenticated;
grant all on table public.report_generation_queue to service_role;

create or replace function public.popup_report_defaults(p_store text)
returns jsonb language sql stable security definer set search_path = public
as $$
  with days as (
    select distinct sold_date
    from public.sold_items
    where regexp_replace(store, '^공동판매', '') = p_store
      and refund_date is null and barcode !~* '^pb[0-9]+$'
      and sold_date >= (now() at time zone 'Asia/Seoul')::date - 120
  ), gaps as (
    select sold_date, sold_date - lag(sold_date) over (order by sold_date) as gap
    from days
  ), latest as (
    select max(sold_date) filter (where gap is null or gap > 14) as start_date,
           max(sold_date) as end_date
    from gaps
  )
  select jsonb_build_object(
    'store', p_store, 'start_date', start_date, 'end_date', end_date,
    'location', coalesce(
      (select location from public.sales_reports
       where store = p_store and btrim(location) <> '' order by end_date desc limit 1),
      (select store_profile->>'address' from public.locations where name = p_store)
    ),
    'kiosks', (select kiosks from public.report_generation_queue
               where store = p_store and kiosks is not null and cardinality(kiosks) > 0
               order by created_at desc limit 1),
    'is_known_store', exists (select 1 from public.sales_reports where store = p_store),
    'has_pending', exists (select 1 from public.report_generation_queue
                           where store = p_store and status in ('pending','running'))
  ) from latest;
$$;

revoke all on function public.popup_report_defaults(text) from public, anon;
grant execute on function public.popup_report_defaults(text) to authenticated, service_role;

create or replace function public.request_popup_report(
  p_store text, p_start_date date, p_end_date date,
  p_kiosks text[] default null, p_location text default null, p_input_qty integer default null
) returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_store text := btrim(p_store);
  v_name text;
  v_kiosks text[];
  v_id uuid;
begin
  if auth.uid() is null and auth.role() is distinct from 'service_role' then
    raise exception '로그인이 필요합니다';
  end if;
  if nullif(v_store, '') is null then
    raise exception '매장명을 입력해 주세요';
  end if;
  if p_start_date is null or p_end_date is null or p_start_date > p_end_date
     or p_end_date - p_start_date > 92 then
    raise exception '시작일과 종료일의 차이는 0~92일이어야 합니다';
  end if;
  if p_input_qty <= 0 then
    raise exception '투입 물량은 1벌 이상이어야 합니다';
  end if;

  select nullif(btrim(name), '') into v_name from public.profiles where id = auth.uid();
  if v_name is null then
    if auth.role() is distinct from 'service_role' then
      raise exception '직원 이름을 먼저 등록해 주세요';
    end if;
    v_name := '관리자';
  end if;

  select array_agg(btrim(code) order by ord) into v_kiosks
  from unnest(p_kiosks) with ordinality as k(code, ord)
  where btrim(code) ~ '^[0-9]{4}$';

  insert into public.report_generation_queue
    (store, start_date, end_date, kiosks, location, input_qty, requested_by)
  values (v_store, p_start_date, p_end_date, v_kiosks, nullif(btrim(p_location), ''), p_input_qty, v_name)
  on conflict (store) where status in ('pending','running') do nothing
  returning id into v_id;
  if v_id is null then
    raise exception '이미 생성 요청이 진행 중입니다';
  end if;
  return v_id;
end;
$$;

revoke all on function public.request_popup_report(text,date,date,text[],text,integer) from public, anon;
grant execute on function public.request_popup_report(text,date,date,text[],text,integer) to authenticated, service_role;

commit;
