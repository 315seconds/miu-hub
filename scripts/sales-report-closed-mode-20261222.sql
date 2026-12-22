begin;

create or replace function public.sales_report_live_diagnostics(p_report_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_store text;
  v_start date;
  v_end date;
  v_profile jsonb;
  v_is_active boolean;
  v_is_closed boolean;
begin
  select store, start_date, end_date into v_store, v_start, v_end
  from public.sales_reports where id = p_report_id;
  if not found then return null; end if;

  select store_profile, is_active into v_profile, v_is_active
  from public.locations where name = v_store;
  v_is_closed := not coalesce(v_is_active, false);

  return (
    with items as (
      select true as sold, s.barcode, s.price, i.brand, i.color, i.pattern, i.photo_url,
             coalesce(c.excel_name, nullif(regexp_replace(i.category, '^온\s*', ''), ''), '미기재') as cat,
             null::integer as age_days,
             case when i.created_at is not null
                  then greatest(0, s.sold_date - (i.created_at at time zone 'Asia/Seoul')::date)
                  else null end as sold_age_days
      from public.sold_items s
      left join public.inventory_items i on i.barcode = s.barcode
      left join public.item_categories c on c.name = regexp_replace(coalesce(i.category,''), '^온\s*', '')
      where regexp_replace(s.store, '^공동판매', '') = v_store
        and s.sold_date between v_start and v_end and s.refund_date is null
        and s.barcode !~* '^pb[0-9]+$'
      union all
      select false, i.barcode, i.price, i.brand, i.color, i.pattern, i.photo_url,
             coalesce(c.excel_name, nullif(regexp_replace(i.category, '^온\s*', ''), ''), '미기재'),
             (now() at time zone 'Asia/Seoul')::date - (i.created_at at time zone 'Asia/Seoul')::date,
             null::integer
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
    ), sold_age_buckets as (
      select b.key, b.label, count(i.sold) as cnt, coalesce(sum(i.price), 0) as amt
      from (values (0,'0~30일',30), (31,'31~60일',60), (61,'61~90일',90),
                   (91,'91~180일',180), (181,'181일+',null)) b(key,label,upper_day)
      left join items i on i.sold and i.sold_age_days is not null
                        and i.sold_age_days >= b.key
                        and (b.upper_day is null or i.sold_age_days <= b.upper_day)
      group by b.key, b.label
    ), sold_price_buckets as (
      select b.key, b.label, count(i.sold) as cnt, coalesce(sum(i.price), 0) as amt
      from (values (0,'1만원 미만',0,9999), (1,'1~2만원',10000,19999), (2,'2~3만원',20000,29999),
                   (3,'3~5만원',30000,49999), (4,'5만원 이상',50000,null)) b(key,label,low_p,high_p)
      left join items i on i.sold and i.price is not null
                        and i.price >= b.low_p
                        and (b.high_p is null or i.price <= b.high_p)
      group by b.key, b.label
    ), sold_summary as (
      select count(*) filter (where sold) as total_cnt,
             coalesce(sum(price) filter (where sold), 0) as total_amt,
             round(avg(price) filter (where sold)) as avg_price,
             count(*) filter (where sold and sold_age_days is not null) as aged_cnt,
             count(*) filter (where sold and sold_age_days >= 181) as old_181_cnt,
             coalesce(sum(price) filter (where sold and sold_age_days >= 181), 0) as old_181_amt,
             (select jsonb_agg(b order by b.key) from sold_age_buckets b) as age_buckets,
             (select jsonb_agg(b order by b.key) from sold_price_buckets b) as price_buckets
      from items
    ), responses as (
      select d.kind,
             case when d.kind = 'brand' then min(d.raw_label) else d.grp_key end as label,
             count(*) filter (where sold) as sold_cnt,
             count(*) filter (where not sold) as stock_cnt,
             count(*) filter (where age_days >= 181) as old_cnt,
             coalesce(sum(price) filter (where sold), 0) as sales_amt,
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
      select label as brand, sold_cnt, avg_price, sales_amt,
             sold_cnt::numeric / nullif((select total_cnt from sold_summary), 0) as sold_share,
             stock_cnt, old_cnt, ratio
      from responses
      where kind = 'brand' and sold_cnt > 0 and label not in ('미기재','보세','SPA')
      order by sold_cnt desc, label limit 8
    ), attributes as (
      select label, sold_cnt, stock_cnt, ratio from responses
      where kind = 'attr' and sold_cnt + stock_cnt >= 10
    ), extremes as (
      (select * from attributes order by ratio desc, label limit 4)
      union
      (select * from attributes order by ratio, label desc limit 4)
    ), sold_attributes as (
      select label, sold_cnt, sales_amt,
             sold_cnt::numeric / nullif((select total_cnt from sold_summary), 0) as sold_share
      from responses
      where kind = 'attr' and sold_cnt > 0
      order by sold_cnt desc, label limit 8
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
      'is_closed', v_is_closed,
      'store_profile', v_profile,
      'stock_summary', (select to_jsonb(s) from summary s),
      'sold_summary', (select to_jsonb(ss) from sold_summary ss),
      'category_pressure', coalesce((select jsonb_agg(c order by ratio desc, sold_cnt desc, cat) from categories c), '[]'),
      'brand_pressure', coalesce((select jsonb_agg(b order by sold_cnt desc, brand) from brands b), '[]'),
      'attribute_response', coalesce((select jsonb_agg(a order by ratio desc, label) from extremes a), '[]'),
      'sold_attributes', coalesce((select jsonb_agg(sa order by sold_cnt desc, label) from sold_attributes sa), '[]'),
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

commit;
