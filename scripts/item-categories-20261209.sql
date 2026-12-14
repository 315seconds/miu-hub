-- 카테고리 기준 테이블 item_categories (입고 화면 목록·"온" 접두사·엑셀 H열 접기·행거 외 분류의 단일 기준)
-- 적용: supabase db query --linked -f scripts/item-categories-20261209.sql
--
-- DB(inventory_items.category)에는 입고 때 고른 세분화 이름이 그대로 저장되고, 엑셀 H열(소분류)에는 excel_name(대분류)으로 접혀 기록된다.
--   예) 숄더백·백팩 → 가방 / 캡모자·비니·버킷햇 → 모자 / 부츠·구두·운동화·신발 → 신발 / 머플러·스카프·넥타이·벨트·ETC → ETC
-- 온라인 입고는 online_prefix=true인 카테고리에만 "온"을 붙인다(DB·엑셀 모두 "온자켓"). 테이블에 없는 이름(과거 값)은 접지 않고, 접두사는 붙이는 쪽(true)으로 본다.
-- 읽는 곳: 허브 화면(shared/categories.js), VM(work_automation/jobs/item_categories.py). 규칙을 바꿀 땐 이 테이블만 고친다.
--   active = 입고 화면 선택 목록에 보이는지(과거 데이터용 이름은 false로 남긴다), hanger = 행거에 거는 물건인지(false면 카테고리 분석의 "행거 외").
-- 소급 변경 없음: 기존 inventory_items 행은 건드리지 않는다.

begin;

create table if not exists public.item_categories (
    name          text primary key check (btrim(name) <> '' and name !~ '^온'),
    excel_name    text    not null check (btrim(excel_name) <> ''),
    online_prefix boolean not null,
    hanger        boolean not null,
    active        boolean not null,
    sort_order    integer not null
);

alter table public.item_categories enable row level security;
drop policy if exists item_categories_select on public.item_categories;
create policy item_categories_select on public.item_categories for select to authenticated using (true);

revoke all on public.item_categories from anon, authenticated;
grant select on public.item_categories to authenticated;
grant select on public.item_categories to service_role;

insert into public.item_categories (name, excel_name, online_prefix, hanger, active, sort_order) values
    -- 의류: 엑셀에도 같은 이름, 온라인 입고면 "온" 접두사
    ('자켓',         '자켓',         true,  true,  true,  10),
    ('바람막이',     '바람막이',     true,  true,  true,  20),
    ('플리스',       '플리스',       true,  true,  true,  30),
    ('PK셔츠',       'PK셔츠',       true,  true,  true,  40),
    ('셔츠',         '셔츠',         true,  true,  true,  50),
    ('스웻셔츠',     '스웻셔츠',     true,  true,  true,  60),
    ('반팔티',       '반팔티',       true,  true,  true,  70),
    ('긴팔티',       '긴팔티',       true,  true,  true,  80),
    ('나시티',       '나시티',       true,  true,  true,  90),
    ('스웨터',       '스웨터',       true,  true,  true,  100),
    ('하와이안셔츠', '하와이안셔츠', true,  true,  true,  110),
    ('타이다이',     '타이다이',     true,  true,  true,  120),
    ('원피스',       '원피스',       true,  true,  true,  130),
    ('스커트',       '스커트',       true,  true,  true,  140),
    ('반바지',       '반바지',       true,  true,  true,  150),
    ('긴바지',       '긴바지',       true,  true,  true,  160),
    ('트랙팬츠',     '트랙팬츠',     true,  true,  true,  170),
    ('블라우스',     '블라우스',     true,  true,  true,  180),
    ('셋업',         '셋업',         true,  true,  true,  190),
    ('C',            'C',            true,  true,  true,  200),
    -- 잡화(2026-12-09 세분화): 접두사 없음, 행거 외
    ('숄더백',       '가방',         false, false, true,  300),
    ('백팩',         '가방',         false, false, true,  310),
    ('캡모자',       '모자',         false, false, true,  320),
    ('비니',         '모자',         false, false, true,  330),
    ('버킷햇',       '모자',         false, false, true,  340),
    ('부츠',         '신발',         false, false, true,  350),
    ('구두',         '신발',         false, false, true,  360),
    ('운동화',       '신발',         false, false, true,  370),
    ('신발',         '신발',         false, false, true,  380),
    ('패브릭',       '패브릭',       false, false, true,  390),
    ('머플러',       'ETC',          false, false, true,  400),
    ('스카프',       'ETC',          false, false, true,  410),
    ('넥타이',       'ETC',          false, false, true,  420),
    ('벨트',         'ETC',          false, false, true,  430),
    ('ETC',          'ETC',          false, false, true,  440),
    -- 과거 데이터용(입력 목록에서는 숨김): 세분화 이전 이름. 기존 행의 엑셀 값·분류를 그대로 해석하기 위해 남긴다
    ('가방',         '가방',         false, false, false, 900),
    ('모자',         '모자',         false, false, false, 910),
    ('패션잡화',     'ETC',          false, false, false, 920),
    ('위탁',         '위탁',         true,  false, false, 930),
    ('봉투',         '봉투',         false, false, false, 940),
    ('민소매',       '민소매',       true,  true,  false, 950),
    ('키즈',         '키즈',         true,  true,  false, 960)
on conflict (name) do nothing;

commit;
