-- 2026-12-14: 매출 리포트 해외 매출을 결제 방식별(알리페이·위챗페이·해외 카드)로 쪼갠 값을 저장한다.
-- 적용 방법 (사용자 확인 후):
--   supabase db query --linked -f scripts/foreign-breakdown-20261214.sql
--
-- 값 형식: [{"label":"알리페이","sales":212600,"cnt":6},{"label":"위챗페이",...},{"label":"해외 카드",...}] (report/js/analyze.js `foreign_breakdown`)
-- 이 컬럼이 생기기 전에 만든 리포트는 NULL(화면이 쪼개기 줄을 건너뜀). 순서: 이 SQL을 먼저 적용한 뒤 허브 코드를 푸시한다(허브 화면 저장이 이 키를 같이 보내므로 컬럼이 없으면 저장 오류).

alter table public.sales_reports add column if not exists foreign_breakdown jsonb;

create or replace function public.upsert_sales_report(p_report jsonb, p_items jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
    insert into public.sales_reports (store, report_type, start_date, end_date, location, label, total_sales, cash_sales, total_cnt,
                                      daily_avg_sales, dom_sales, dom_cnt, dom_share, for_sales, for_cnt, foreign_share, peak_hour,
                                      peak_sales, top_category, hourly_data, top_categories, foreign_keywords, foreign_breakdown)
    values (p_report->>'store', p_report->>'report_type', (p_report->>'start_date')::date, (p_report->>'end_date')::date,
            p_report->>'location', p_report->>'label', (p_report->>'total_sales')::bigint, (p_report->>'cash_sales')::integer,
            (p_report->>'total_cnt')::integer, (p_report->>'daily_avg_sales')::bigint, (p_report->>'dom_sales')::bigint,
            (p_report->>'dom_cnt')::integer, (p_report->>'dom_share')::numeric, (p_report->>'for_sales')::bigint,
            (p_report->>'for_cnt')::integer, (p_report->>'foreign_share')::numeric, (p_report->>'peak_hour')::smallint,
            (p_report->>'peak_sales')::bigint, p_report->>'top_category', p_report->'hourly_data', p_report->'top_categories',
            array(select jsonb_array_elements_text(p_report->'foreign_keywords')), p_report->'foreign_breakdown')
    on conflict (store, report_type, start_date, end_date) do update set
        location = excluded.location, label = excluded.label, total_sales = excluded.total_sales, cash_sales = excluded.cash_sales,
        total_cnt = excluded.total_cnt, daily_avg_sales = excluded.daily_avg_sales, dom_sales = excluded.dom_sales,
        dom_cnt = excluded.dom_cnt, dom_share = excluded.dom_share, for_sales = excluded.for_sales, for_cnt = excluded.for_cnt,
        foreign_share = excluded.foreign_share, peak_hour = excluded.peak_hour, peak_sales = excluded.peak_sales,
        top_category = excluded.top_category, hourly_data = excluded.hourly_data, top_categories = excluded.top_categories,
        foreign_keywords = excluded.foreign_keywords, foreign_breakdown = excluded.foreign_breakdown, updated_at = now()
    returning id into v_id;

    delete from public.sales_report_items where report_id = v_id;
    insert into public.sales_report_items (report_id, transaction_time, barcode, category, category_base, is_online, is_foreign,
                                           item_amount, approved_amount, card_issuer)
    select v_id, (e->>'transaction_time')::timestamptz, e->>'barcode', e->>'category', e->>'category_base',
           (e->>'is_online')::boolean, (e->>'is_foreign')::boolean, (e->>'item_amount')::numeric, (e->>'approved_amount')::bigint,
           e->>'card_issuer'
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e;
    return v_id;
end
$$;

revoke all on function public.upsert_sales_report(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_sales_report(jsonb, jsonb) to service_role;
