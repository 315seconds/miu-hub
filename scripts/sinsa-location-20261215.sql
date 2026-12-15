-- 2026-12-15: 신사 팝업 리포트에 주소를 넣어 리포트 화면(report/view.html)의 "위치" 지도가 보이게 한다.
-- 화면은 sales_reports.location 으로 구글 지도를 띄운다. VM monthly_report.py `STORES["신사"]["location"]`도 같은 주소라 이후 자동 생성분도 채워진다.
-- 적용: supabase db query --linked -f scripts/sinsa-location-20261215.sql

update public.sales_reports
set location = '서울 강남구 압구정로14길 6', updated_at = now()
where store = '신사' and report_type = 'popup' and location is null;
