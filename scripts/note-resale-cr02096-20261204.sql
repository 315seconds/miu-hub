-- CR02096: sold_items 는 바코드당 1행이라 11/22 판매·12/2 환불이 이력에서 사라지므로(fix-resale-cr02096-20261204.sql)
-- 물건 이력의 "판매 완료" 줄 아래에 보이도록 inventory_items.note 에 한 줄 남긴다.
do $$
declare n int;
begin
    update public.inventory_items
       set note = '11/22 198,000원 카드 판매 → 12/2 카드 환불 후 같은 날 99,000원 계좌이체 재판매'
     where barcode = 'CR02096' and note is null and status = 'sold';
    get diagnostics n = row_count;
    if n <> 1 then
        raise exception '예상과 다른 행 수(inventory_items=%) — 롤백', n;
    end if;
end $$;
