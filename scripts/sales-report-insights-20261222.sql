begin;

alter table public.sales_reports add column if not exists ai_insights jsonb;
alter table public.locations add column if not exists store_profile jsonb;

update public.locations l
set store_profile = jsonb_build_object('mode', p.mode, 'hours', p.hours, 'floor', p.floor,
                                       'address', p.address, 'note', p.note)
from (values
  ('성수','유인 본점','11:00–20:00','1층','서울 성동구 아차산로 166','하이엔드·외국인 비중 높은 본점'),
  ('건대','24시간 무인','24시간','1층','서울 광진구 동일로22길 97','대학가·야간 유흥 동선'),
  ('신사','24시간 무인','24시간','1층 단독','서울 강남구 압구정로14길 6','가로수길 인근 1층 단독 운영'),
  ('홍대입구','24시간 무인','24시간','반층 계단 1층','서울 마포구 와우산로 99 1층','반층 계단 올라가는 1층 단독 운영'),
  ('좋은습관','24시간 무인','24시간 (첫차~막차 유동)','뚝섬역 역사 내 2층','서울 성동구 아차산로 18 2층','뚝섬역 역사 내 상가 2층, 첫차 이전·막차 이후 심야 유입 거의 없음'),
  ('상수','24시간 무인','24시간','1층 (골목 안쪽)','서울 마포구 독막로19길 32 1층','골목 안쪽 입지로 자연 유입이 쉽지 않음')
) p(name, mode, hours, floor, address, note)
where l.name = p.name;

create or replace function public.sales_report_live_diagnostics(p_report_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_store text;
  v_start date;
  v_end date;
  v_profile jsonb;
begin
  select store, start_date, end_date into v_store, v_start, v_end
  from public.sales_reports where id = p_report_id;
  if not found then return null; end if;
  select store_profile into v_profile from public.locations where name = v_store;

  return (
    with items as (
      select true as sold, s.barcode, s.price, i.brand, i.color, i.pattern, i.photo_url,
             coalesce(c.excel_name, nullif(regexp_replace(i.category, '^온\s*', ''), ''), '미기재') as cat,
             null::integer as age_days
      from public.sold_items s
      left join public.inventory_items i on i.barcode = s.barcode
      left join public.item_categories c on c.name = regexp_replace(coalesce(i.category,''), '^온\s*', '')
      where regexp_replace(s.store, '^공동판매', '') = v_store
        and s.sold_date between v_start and v_end and s.refund_date is null
        and s.barcode !~* '^pb[0-9]+$'
      union all
      select false, i.barcode, i.price, i.brand, i.color, i.pattern, i.photo_url,
             coalesce(c.excel_name, nullif(regexp_replace(i.category, '^온\s*', ''), ''), '미기재'),
             (now() at time zone 'Asia/Seoul')::date - (i.created_at at time zone 'Asia/Seoul')::date
      from public.inventory_items i
      left join public.item_categories c on c.name = regexp_replace(coalesce(i.category,''), '^온\s*', '')
      where i.location = v_store and i.status = 'in_stock'
    ), buckets as (
      select b.key, b.label, count(i.sold) as cnt, coalesce(sum(i.price), 0) as amt
      from (values (0,'0~30일',30), (31,'31~60일',60), (61,'61~90일',90),
                   (91,'91~180일',180), (181,'181일+',null)) b(key,label,upper_day)
      left join items i on not i.sold and i.age_days >= b.key
                        and (b.upper_day is null or i.age_days <= b.upper_day)
      group by b.key, b.label
    ), summary as (
      select count(*) filter (where not sold) as total_cnt,
             coalesce(sum(price) filter (where not sold), 0) as total_amt,
             count(*) filter (where age_days >= 181) as old_181_cnt,
             coalesce(sum(price) filter (where age_days >= 181), 0) as old_181_amt,
             round(count(*) filter (where not sold)::numeric * (v_end - v_start + 1)
                   / nullif(count(*) filter (where sold), 0), 1) as coverage_days,
             (select jsonb_agg(b order by b.key) from buckets b) as buckets
      from items
    ), responses as (
      select d.kind,
             case when d.kind = 'brand' then min(d.raw_label) else d.grp_key end as label,
             count(*) filter (where sold) as sold_cnt,
             count(*) filter (where not sold) as stock_cnt,
             count(*) filter (where age_days >= 181) as old_cnt,
             round(avg(price) filter (where sold)) as avg_price,
             count(*) filter (where sold)::numeric / count(*) as ratio
      from items i
      cross join lateral (values
        ('cat', i.cat, i.cat),
        ('brand', upper(nullif(trim(i.brand), '')), nullif(trim(i.brand), '')),
        ('attr', '컬러 · ' || nullif(trim(i.color), ''), '컬러 · ' || nullif(trim(i.color), '')),
        ('attr', '패턴 · ' || nullif(trim(i.pattern), ''), '패턴 · ' || nullif(trim(i.pattern), ''))
      ) d(kind, grp_key, raw_label)
      where d.grp_key is not null
      group by d.kind, d.grp_key
    ), categories as (
      select label as cat, sold_cnt, stock_cnt, ratio from responses
      where kind = 'cat' order by ratio desc, sold_cnt desc, label limit 8
    ), brands as (
      select label as brand, sold_cnt, avg_price, stock_cnt, old_cnt, ratio from responses
      where kind = 'brand' and sold_cnt > 0 and label not in ('미기재','보세','SPA')
      order by sold_cnt desc, label limit 8
    ), attributes as (
      select label, sold_cnt, stock_cnt, ratio from responses
      where kind = 'attr' and sold_cnt + stock_cnt >= 10
    ), extremes as (
      (select * from attributes order by ratio desc, label limit 4)
      union
      (select * from attributes order by ratio, label desc limit 4)
    ), sold_photos as (
      select barcode, brand, cat, price, color, photo_url from items
      where sold and trim(photo_url) <> ''
      order by price desc nulls last, barcode limit 8
    ), old_photos as (
      select barcode, brand, cat, price, color, age_days, photo_url from items
      where age_days >= 181 and trim(photo_url) <> ''
      order by age_days desc, barcode limit 8
    )
    select jsonb_build_object(
      'store_profile', v_profile,
      'stock_summary', (select to_jsonb(s) from summary s),
      'category_pressure', coalesce((select jsonb_agg(c order by ratio desc, sold_cnt desc, cat) from categories c), '[]'),
      'brand_pressure', coalesce((select jsonb_agg(b order by sold_cnt desc, brand) from brands b), '[]'),
      'attribute_response', coalesce((select jsonb_agg(a order by ratio desc, label) from extremes a), '[]'),
      'sample_photos', jsonb_build_object(
        'sold', coalesce((select jsonb_agg(p order by price desc nulls last, barcode) from sold_photos p), '[]'),
        'old', coalesce((select jsonb_agg(p order by age_days desc, barcode) from old_photos p), '[]')
      )
    )
  );
end;
$$;

revoke all on function public.sales_report_live_diagnostics(uuid) from public, anon;
grant execute on function public.sales_report_live_diagnostics(uuid) to authenticated, service_role;

create or replace function public.set_sales_report_insights(p_report_id uuid, p_insights jsonb)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not coalesce(public.is_admin(), false) then
    raise exception 'forbidden';
  end if;
  update public.sales_reports set ai_insights = p_insights, updated_at = now() where id = p_report_id;
end;
$$;

revoke all on function public.set_sales_report_insights(uuid, jsonb) from public, anon;
grant execute on function public.set_sales_report_insights(uuid, jsonb) to authenticated, service_role;

commit;
