-- 숲이 성취 포트폴리오: study_ 테이블과 RLS. 여러 번 실행해도 된다.
-- 기존 family_/lib_/kakao_ 테이블, 정책, private 함수는 건드리지 않는다.
-- 권한: anon 은 아무것도 못 한다. 부모는 전부, 아이는 kid_visible 인 행만 읽는다.
-- 상담 노트, 지출, 문항 기록, 리포트 프리셋은 부모 전용이다.

create or replace function public.study_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke all on function public.study_touch_updated_at() from public, anon, authenticated;

-- ---------- 테이블 ----------
create table if not exists public.study_events (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  kind text not null default 'other' check (kind in ('exam','award','cert','camp','milestone','other')),
  title text not null,
  org text not null default '',
  subject text not null default '',
  result_text text not null default '',
  summary text not null default '',
  emoji text not null default '',
  ach_ref text,                         -- 가족 대시보드 성취 기록 id (값은 복사하지 않고 증빙만 붙일 때)
  kid_visible boolean not null default true,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_assessments (
  id uuid primary key default gen_random_uuid(),
  series_key text not null default '',  -- 비교 축. 같은 시험끼리 같은 값 (kma, academy_math ...)
  title text not null,
  taken_on date not null,
  subject text not null default '',
  org text not null default '',
  score numeric,
  max_score numeric,
  percentile numeric,
  rank_text text not null default '',
  level_text text not null default '',
  kid_visible boolean not null default false,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_books (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '',
  title text not null,
  publisher text not null default '',
  series text not null default '',
  level_text text not null default '',
  difficulty smallint check (difficulty between 1 and 5),
  status text not null default 'active' check (status in ('active','done','hold')),
  started_on date,
  finished_on date,
  parent_note text not null default '',
  kid_note text not null default '',
  next_reco text not null default '',
  cover_scan_id uuid,
  kid_visible boolean not null default true,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_book_units (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.study_books(id) on delete cascade,
  idx integer not null default 0,
  title text not null default '',
  total_q integer check (total_q >= 0),
  correct_q integer check (correct_q >= 0),
  done_on date,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (correct_q is null or total_q is null or correct_q <= total_q)
);

create table if not exists public.study_scans (
  id uuid primary key default gen_random_uuid(),
  path text not null unique,
  thumb_path text,
  kind text not null default 'other' check (kind in ('exam','answer_sheet','workbook','award','report_card','other')),
  group_id uuid,                        -- 한 번에 올린 묶음
  page_no integer,
  source text not null default 'upload' check (source in ('upload','cleaner')),
  orig_name text not null default '',
  w integer, h integer,
  bytes bigint not null default 0,      -- 원본 + 썸네일
  sha256 text unique,                   -- 같은 파일을 두 번 올리지 않게
  taken_on date,
  assessment_id uuid references public.study_assessments(id) on delete set null,
  book_id uuid references public.study_books(id) on delete set null,
  event_id uuid references public.study_events(id) on delete set null,
  status text not null default 'uploaded' check (status in ('uploaded','drafted','confirmed','rejected')),
  draft jsonb,                          -- AI 초안. 확정 전에는 어디에도 반영되지 않는다
  draft_by text,
  draft_at timestamptz,
  reviewed_by text,
  reviewed_at timestamptz,
  kid_visible boolean not null default false,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'study_books_cover_scan_fk') then
    alter table public.study_books add constraint study_books_cover_scan_fk
      foreign key (cover_scan_id) references public.study_scans(id) on delete set null;
  end if;
end $$;

create table if not exists public.study_items (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid references public.study_assessments(id) on delete cascade,
  book_unit_id uuid references public.study_book_units(id) on delete cascade,
  scan_id uuid references public.study_scans(id) on delete set null,
  q_no text not null default '',
  unit text not null default '',
  qtype text not null default '',
  points numeric,
  earned numeric,
  result text not null check (result in ('correct','wrong','partial','skipped')),
  error_cause text check (error_cause in ('calc','concept','misread','time','untouched')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (assessment_id is not null or book_unit_id is not null),
  check (error_cause is null or result <> 'correct')
);

create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  note_date date not null,
  kind text not null default 'academy' check (kind in ('academy','school','home','observation')),
  org text not null default '',
  teacher text not null default '',
  subjects text[] not null default '{}',
  tags text[] not null default '{}',
  title text not null default '',
  body text not null default '',
  strengths text not null default '',
  cautions text not null default '',
  next_actions text not null default '',
  follow_up_on date,
  done boolean not null default false,
  pinned boolean not null default false,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_plans (
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  title text not null,
  kind text not null default 'other' check (kind in ('contest','camp','exam','academy','other')),
  org text not null default '',
  emoji text not null default '',
  status text not null default 'planned' check (status in ('planned','done','canceled')),
  note text not null default '',
  kid_visible boolean not null default true,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null default 'other' check (category in ('contest_fee','camp','academy','book','material','other')),
  title text not null,
  amount integer not null check (amount >= 0),   -- 원
  org text not null default '',
  subject text not null default '',
  plan_id uuid references public.study_plans(id) on delete set null,
  book_id uuid references public.study_books(id) on delete set null,
  event_id uuid references public.study_events(id) on delete set null,
  memo text not null default '',
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_report_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  config jsonb not null default '{}',
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- 인덱스 ----------
create index if not exists study_events_date_idx        on public.study_events (event_date);
create index if not exists study_assessments_series_idx on public.study_assessments (series_key, taken_on);
create index if not exists study_book_units_book_idx    on public.study_book_units (book_id, idx);
create index if not exists study_books_cover_idx        on public.study_books (cover_scan_id);
create index if not exists study_scans_status_idx       on public.study_scans (status);
create index if not exists study_scans_assessment_idx   on public.study_scans (assessment_id);
create index if not exists study_scans_book_idx         on public.study_scans (book_id);
create index if not exists study_scans_event_idx        on public.study_scans (event_id);
create index if not exists study_items_assessment_idx   on public.study_items (assessment_id);
create index if not exists study_items_unit_idx         on public.study_items (book_unit_id);
create index if not exists study_items_scan_idx         on public.study_items (scan_id);
create index if not exists study_notes_date_idx         on public.study_notes (note_date);
create index if not exists study_plans_date_idx         on public.study_plans (plan_date);
create index if not exists study_expenses_date_idx      on public.study_expenses (spent_on);
create index if not exists study_expenses_plan_idx      on public.study_expenses (plan_id);
create index if not exists study_expenses_book_idx      on public.study_expenses (book_id);
create index if not exists study_expenses_event_idx     on public.study_expenses (event_id);

-- ---------- 권한, RLS, updated_at ----------
do $$
declare t text;
begin
  foreach t in array array['study_events','study_assessments','study_books','study_book_units','study_scans',
                           'study_items','study_notes','study_plans','study_expenses','study_report_presets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop trigger if exists study_touch on public.%I', t);
    execute format('create trigger study_touch before update on public.%I for each row execute function public.study_touch_updated_at()', t);
  end loop;

  -- 부모 전용
  foreach t in array array['study_items','study_notes','study_expenses','study_report_presets'] loop
    execute format('drop policy if exists "parents all" on public.%I', t);
    execute format('create policy "parents all" on public.%I for all to authenticated
                    using ((select private.is_parent())) with check ((select private.is_parent()))', t);
  end loop;

  -- 부모 전부 + 아이는 kid_visible 만 읽기
  foreach t in array array['study_events','study_assessments','study_books','study_scans','study_plans'] loop
    execute format('drop policy if exists "read parent or visible" on public.%I', t);
    execute format('create policy "read parent or visible" on public.%I for select to authenticated
                    using ((select private.is_parent()) or (kid_visible and (select private.is_member())))', t);
  end loop;

  -- 쓰기는 부모만
  foreach t in array array['study_events','study_assessments','study_books','study_scans','study_plans','study_book_units'] loop
    execute format('drop policy if exists "parents insert" on public.%I', t);
    execute format('drop policy if exists "parents update" on public.%I', t);
    execute format('drop policy if exists "parents delete" on public.%I', t);
    execute format('create policy "parents insert" on public.%I for insert to authenticated with check ((select private.is_parent()))', t);
    execute format('create policy "parents update" on public.%I for update to authenticated
                    using ((select private.is_parent())) with check ((select private.is_parent()))', t);
    execute format('create policy "parents delete" on public.%I for delete to authenticated using ((select private.is_parent()))', t);
  end loop;
end $$;

-- 단원은 책이 보이는 경우에만 아이가 읽는다
drop policy if exists "read parent or visible book" on public.study_book_units;
create policy "read parent or visible book" on public.study_book_units for select to authenticated
  using ((select private.is_parent())
         or ((select private.is_member())
             and exists (select 1 from public.study_books b where b.id = book_id and b.kid_visible)));
