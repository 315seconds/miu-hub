-- 2026-12-15: 신사 2026-09 매출 리포트에서 8/24 중복결제 환불(9/1, -37,600원)을 반영한다.
-- 8/24 11:56·11:57에 같은 물건 3개(C91392·C33405·C79631)가 같은 해외 카드로 37,600원씩 두 번 승인됐고, 9/1에 중복분이 환불됐다(사용자 확인).
-- 키움 영수증·카드 파일에는 이 환불(취소)이 없어 키오스크 기준 리포트가 시트보다 37,600원 많았다(시트는 9/1 행에 환불 -37,600 기록).
-- 월간 리포트를 --accept-sheet-diff로 저장한 뒤 이 SQL로 총매출·해외 매출(환불 카드는 해외 카드)·비중·일평균·해외 카드 항목만 고친다.
-- 건수(273)·시간대 차트·아이템 행은 그대로(환불 시각·아이템이 파일에 없다). 8월 리포트는 이중 결제 2건을 그대로 포함한다(그 달 시트도 같다).
-- 적용: supabase db query --linked -f scripts/fix-sinsa-sep-refund-20261215.sql
-- 재생성(월간 리포트를 다시 돌려 이 행을 덮어쓰면) 이 정정이 사라지므로 그때 다시 적용한다.

begin;

update public.sales_reports
set total_sales = total_sales - 37600,
    for_sales = for_sales - 37600,
    foreign_share = round((for_sales - 37600)::numeric / (total_sales - 37600), 4),
    dom_share = round(dom_sales::numeric / (total_sales - 37600), 4),
    daily_avg_sales = round((total_sales - 37600)::numeric / 30),
    foreign_breakdown = (
        select jsonb_agg(case when e->>'label' = '해외 카드'
                              then jsonb_set(e, '{sales}', to_jsonb(((e->>'sales')::bigint - 37600)))
                              else e end order by o)
        from jsonb_array_elements(foreign_breakdown) with ordinality as t(e, o)
    ),
    updated_at = now()
where store = '신사' and report_type = 'popup' and start_date = '2026-09-01' and end_date = '2026-09-30'
  and total_sales = 5795500 and for_sales = 1112900;   -- 이미 고쳤거나 다른 값이면 0행

commit;
