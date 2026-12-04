-- 공동판매 월 엑셀 내려받기 (홈 "조회 · 출력" → joint-sheet/)
-- 집·외부 PC에서 Dropbox에 못 들어갈 때 허브에서 받는다.
-- VM(work_automation/scripts/joint_sheet_publish.py, 크론 10분)이 Dropbox 현재 월 파일을
-- 비공개 버킷 joint-sheets 에 복사하고 joint_sheet_exports 에 한 줄 남긴다(service_role만 쓴다).
-- 읽기: 로그인 직원 전체. 파일은 화면이 짧은 서명 URL로 연다.

create table if not exists public.joint_sheet_exports (
    month            text primary key check (month ~ '^\d{4}-\d{2}$'),   -- 예 2026-12
    storage_path     text not null,                                      -- 버킷 joint-sheets 안의 경로(ASCII)
    file_name        text not null,                                      -- 받을 때 파일 이름, 예 2026.12_공동판매.xlsx
    size_bytes       bigint not null,
    dropbox_rev      text not null,                                      -- 바뀌었을 때만 다시 올리려는 기준
    dropbox_modified timestamptz not null,                               -- Dropbox에서 마지막으로 저장된 시각
    synced_at        timestamptz not null default now()                  -- 허브로 복사한 시각
);

alter table public.joint_sheet_exports enable row level security;

drop policy if exists joint_sheet_exports_select on public.joint_sheet_exports;
create policy joint_sheet_exports_select on public.joint_sheet_exports for select to authenticated using (true);

-- grant 규칙(docs/SUPABASE_DATA_API_GRANT_CHANGE_20261030.md): 쓰기는 service_role만
revoke all on public.joint_sheet_exports from anon, authenticated;
grant select on public.joint_sheet_exports to authenticated;
grant select, insert, update, delete on public.joint_sheet_exports to service_role;

-- ── 파일 저장소(비공개, 쓰기는 service_role = 정책 없음) ───────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('joint-sheets', 'joint-sheets', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists joint_sheets_select on storage.objects;
create policy joint_sheets_select on storage.objects for select to authenticated using (bucket_id = 'joint-sheets');
