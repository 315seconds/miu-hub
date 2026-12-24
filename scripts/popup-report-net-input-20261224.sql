-- popup_report_defaults에 이동 세션 기반 순투입 물량(input_qty = 총 투입 - 종료 전일 이전 중간 회수) 자동 계산 추가
begin;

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
  ), move_in as (
    select coalesce(count(si.id), 0)::integer as in_qty
    from latest l
    join public.move_sessions m
      on l.start_date is not null and l.end_date is not null
     and m.status in ('approved', 'processed')
     and not coalesce(m.is_correction, false)
     and m.to_location = p_store
     and m.session_date between l.start_date - 10 and l.end_date
    join public.session_items si
      on si.session_id = m.id
     and not coalesce(si.is_error, false)
  ), move_out_by_day as (
    select m.session_date, count(si.id)::integer as day_cnt
    from latest l
    join public.move_sessions m
      on l.start_date is not null and l.end_date is not null
     and m.status in ('approved', 'processed')
     and not coalesce(m.is_correction, false)
     and m.from_location = p_store
     and m.session_date between l.start_date - 10 and l.end_date - 1
    join public.session_items si
      on si.session_id = m.id
     and not coalesce(si.is_error, false)
    group by m.session_date
  ), moves as (
    select
      mi.in_qty,
      -- 하루 회수량이 총 투입의 35% 이상이면 철수 이동으로 보고 중간 회수에서 제외
      coalesce((
        select sum(d.day_cnt) from move_out_by_day d
        where mi.in_qty = 0 or d.day_cnt < mi.in_qty * 0.35
      ), 0)::integer as out_qty
    from move_in mi
  )
  select jsonb_build_object(
    'store', p_store, 'start_date', l.start_date, 'end_date', l.end_date,
    'location', coalesce(
      (select location from public.sales_reports
       where store = p_store and btrim(location) <> '' order by end_date desc limit 1),
      (select store_profile->>'address' from public.locations where name = p_store)
    ),
    'kiosks', (select kiosks from public.report_generation_queue
               where store = p_store and kiosks is not null and cardinality(kiosks) > 0
               order by created_at desc limit 1),
    'input_qty', case when mv.in_qty - mv.out_qty > 0 then mv.in_qty - mv.out_qty else null end,
    'input_in_qty', mv.in_qty,
    'input_out_qty', mv.out_qty,
    'is_known_store', exists (select 1 from public.sales_reports where store = p_store),
    'has_pending', exists (select 1 from public.report_generation_queue
                           where store = p_store and status in ('pending','running'))
  ) from latest l cross join moves mv;
$$;

revoke all on function public.popup_report_defaults(text) from public, anon;
grant execute on function public.popup_report_defaults(text) to authenticated, service_role;

commit;
