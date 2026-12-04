-- 단건 정정: CR02096(바람막이)는 2026-11-22 공동판매무성에서 198,000원(카드)에 팔렸다. 하자가 뒤늦게 발견돼
-- 2026-12-02 카드결제를 취소(환불 -198,000)하고, 같은 날 99,000원 계좌이체로 같은 손님에게 다시 팔았다.
-- 엑셀(12월 전매장매출)에는 12/2 행 두 줄(환불 -198,000, 재판매 +99,000)로 남긴다.
-- sold_items 는 바코드당 1행(UNIQUE)이고 sold_sync 는 전날 행만 한 번 읽는다. 12/2 행은 이 SQL 작성 시점(12/4)에
-- 아직 시트에 없었고 12/3 00:30 동기화도 지났으므로 자동으로는 들어오지 않는다. 같은 날 환불·판매를 수동으로
-- 돌리면 동기화의 중복 제거가 환불을 우선해 재판매가 사라지니 sync_sold_items.py 를 12/2로 수동 실행하지 말 것.
-- 변경: sold_items 1행(11/22 198,000 → 12/2 99,000, 환불 필드 없음). inventory_items 는 이미 sold 이고 위치 무성이라 건드리지 않는다.
-- 11/22의 198,000원 판매와 환불은 DB에서 사라지고 엑셀에만 남는다(순매출은 12/2 99,000원).
-- 적용 전 값은 맥 ~/backups/sold_items_cr02096_before_20261204.json 에 저장해 뒀다.
do $$
declare n_sold int;
begin
    update public.sold_items
       set sold_date = date '2026-12-02', price = 99000, refund_date = null, refund_type = null
     where id = '1150f02d-626b-4b3e-951b-5f79e652298c'
       and barcode = 'CR02096' and sold_date = date '2026-11-22' and price = 198000
       and store = '공동판매무성' and quantity = 1 and refund_date is null;
    get diagnostics n_sold = row_count;

    if n_sold <> 1 then
        raise exception '예상과 다른 행 수(sold_items=%) — 롤백', n_sold;
    end if;

    if not exists (select 1 from public.inventory_items where barcode = 'CR02096' and status = 'sold' and location = '무성') then
        raise exception 'inventory_items CR02096 가 sold/무성이 아님 — 롤백';
    end if;
end $$;
