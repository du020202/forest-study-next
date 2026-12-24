-- 피드백 확장(study_notes) + 수업·숙제 링크(study_links). 여러 번 실행해도 된다.
-- 기존 family_/lib_/kakao_ 테이블, 정책, private 함수는 건드리지 않는다.

-- 1) study_notes 확장: 피드백 출처·강점/보강점 태그 추가 (기존 상담노트와 100% 호환)
alter table public.study_notes
  add column if not exists source_type text not null default 'other'
    check (source_type in ('homeroom','english','math','other')),
  add column if not exists source_name text not null default '',
  add column if not exists strength_tags text[] not null default '{}',
  add column if not exists weakness_tags text[] not null default '{}';

create index if not exists study_notes_source_type_idx on public.study_notes (source_type);
create index if not exists study_notes_strength_tags_idx on public.study_notes using gin (strength_tags);
create index if not exists study_notes_weakness_tags_idx on public.study_notes using gin (weakness_tags);

-- 2) 수업·숙제 링크 (비밀번호 평문 컬럼은 절대 두지 않는다)
create table if not exists public.study_links (
  id uuid primary key default gen_random_uuid(),
  site_name text not null,
  category text not null default '기타',
  url text not null,
  login_id text not null default '',
  login_method text not null default '자체',
  memo text not null default '',
  visible_to_kid boolean not null default false,
  created_by text default private.member_key(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists study_links_category_idx on public.study_links (category, site_name);
create index if not exists study_links_visible_idx on public.study_links (visible_to_kid);

alter table public.study_links enable row level security;
revoke all on public.study_links from public, anon;
grant select, insert, update, delete on public.study_links to authenticated;
grant all on public.study_links to service_role;

drop trigger if exists study_touch on public.study_links;
create trigger study_touch before update on public.study_links
  for each row execute function public.study_touch_updated_at();

drop policy if exists "read parent or visible" on public.study_links;
create policy "read parent or visible" on public.study_links for select to authenticated
  using ((select private.is_parent()) or (visible_to_kid and (select private.is_member())));

drop policy if exists "parents insert" on public.study_links;
create policy "parents insert" on public.study_links for insert to authenticated
  with check ((select private.is_parent()));

drop policy if exists "parents update" on public.study_links;
create policy "parents update" on public.study_links for update to authenticated
  using ((select private.is_parent())) with check ((select private.is_parent()));

drop policy if exists "parents delete" on public.study_links;
create policy "parents delete" on public.study_links for delete to authenticated
  using ((select private.is_parent()));
