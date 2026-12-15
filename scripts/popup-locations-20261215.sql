-- 2026-12-15: 장기 팝업 3곳(좋은습관·상수·홍대입구) 리포트에 주소를 넣어 리포트 화면의 "위치" 지도가 보이게 한다(신사는 sinsa-location-20261215.sql).
-- VM monthly_report.py `STORES[...]["location"]`도 같은 주소라 이후 자동 생성분도 채워진다.
-- 적용: supabase db query --linked -f scripts/popup-locations-20261215.sql

update public.sales_reports r
set location = v.addr, updated_at = now()
from (values
    ('좋은습관', '서울 성동구 아차산로 18 2층'),
    ('상수',     '서울 마포구 독막로19길 32 1층'),
    ('홍대입구', '서울 마포구 와우산로 99 1층')
) as v(store, addr)
where r.store = v.store and r.report_type = 'popup' and r.location is null;
