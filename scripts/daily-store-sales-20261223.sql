-- 홈 화면 "어제 매출" 카드용 매장별 일별 총매출 요약 테이블 + home_sales_summary() 갱신
-- 목적: 슬랙 일일 매출 정산과 허브 메인화면 매출 금액을 1원 단위까지 일치(종이봉투 PB·미등록상품·환불 포함),
--       판매 벌수(items)는 기존과 동일하게 sold_items 기준 순수 옷 벌수 유지.
-- 적용: supabase db query --linked -f scripts/daily-store-sales-20261223.sql

create table if not exists public.daily_store_sales (
    sale_date date not null,
    store text not null,
    total_sales bigint not null default 0,
    updated_at timestamptz not null default now(),
    primary key (sale_date, store)
);

alter table public.daily_store_sales enable row level security;

drop policy if exists daily_store_sales_select on public.daily_store_sales;
create policy daily_store_sales_select on public.daily_store_sales
    for select to authenticated
    using (true);

revoke all on table public.daily_store_sales from public, anon;
revoke all on table public.daily_store_sales from authenticated;
grant select on table public.daily_store_sales to authenticated;
grant all on table public.daily_store_sales to service_role;

create or replace function public.home_sales_summary()
returns table (sale_date date, store text, sales bigint, items integer, prev_sales bigint, prev_items integer, active boolean)
language sql stable set search_path = public as $$
    with d as (select public.store_today() - 1 as day),
    flags as (
        select exists(select 1 from public.daily_store_sales where sale_date = (select day from d)) as has_cur,
               exists(select 1 from public.daily_store_sales where sale_date = (select day from d) - 7) as has_prev
    ),
    item_agg as (
        select btrim(replace(s.store, '공동판매', '')) as store,
               coalesce(sum(s.price) filter (where s.sold_date = (select day from d)), 0)::bigint as sales,
               (count(*) filter (where s.sold_date = (select day from d)))::integer as items,
               coalesce(sum(s.price) filter (where s.sold_date = (select day from d) - 7), 0)::bigint as prev_sales,
               (count(*) filter (where s.sold_date = (select day from d) - 7))::integer as prev_items,
               bool_or(s.sold_date >= (select day from d) - 2) as active
        from public.sold_items s
        where auth.uid() is not null
          and s.sold_date between (select day from d) - 7 and (select day from d)
          and s.price > 0
          and s.refund_date is null
          and upper(s.barcode) not like 'PB%'
        group by btrim(replace(s.store, '공동판매', ''))
    ),
    sheet_agg as (
        select btrim(replace(ds.store, '공동판매', '')) as store,
               coalesce(sum(ds.total_sales) filter (where ds.sale_date = (select day from d)), 0)::bigint as sales,
               coalesce(sum(ds.total_sales) filter (where ds.sale_date = (select day from d) - 7), 0)::bigint as prev_sales,
               bool_or(ds.sale_date >= (select day from d) - 2 and ds.total_sales <> 0) as active
        from public.daily_store_sales ds
        where auth.uid() is not null
          and ds.sale_date between (select day from d) - 7 and (select day from d)
        group by btrim(replace(ds.store, '공동판매', ''))
    ),
    merged as (
        select coalesce(sa.store, ia.store) as store,
               case when (select has_cur from flags) then coalesce(sa.sales, 0) else coalesce(ia.sales, 0) end::bigint as sales,
               coalesce(ia.items, 0)::integer as items,
               case when (select has_prev from flags) then coalesce(sa.prev_sales, 0) else coalesce(ia.prev_sales, 0) end::bigint as prev_sales,
               coalesce(ia.prev_items, 0)::integer as prev_items,
               coalesce(sa.active, false) or coalesce(ia.active, false) as active
        from sheet_agg sa
        full outer join item_agg ia on ia.store = sa.store
    )
    select (select day from d) as sale_date,
           m.store,
           m.sales,
           m.items,
           m.prev_sales,
           m.prev_items,
           m.active
    from merged m
    where auth.uid() is not null
    order by m.active desc, m.sales desc, m.store
$$;

revoke all on function public.home_sales_summary() from public, anon;
grant execute on function public.home_sales_summary() to authenticated, service_role;
