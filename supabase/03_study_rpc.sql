-- 검수 확정: 스캔 묶음 하나를 기록 하나에 연결하고 문항을 넣는다. 전부 되거나 전부 안 된다.
-- security invoker 라서 RLS 가 그대로 적용된다. 여러 번 확정하면 그 스캔의 문항만 새로 바꾼다.
-- p_payload: { target: assessment|event|book_unit|none, target_id?, record?{}, book_id?, unit?{id,title,total_q,correct_q},
--              ach_ref?, kind, taken_on?, kid_visible, items:[{scan_id,q_no,unit,qtype,points,earned,result,error_cause,note}] }
create or replace function public.study_confirm_scans(p_scans uuid[], p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  t text := p_payload->>'target';
  tid uuid := nullif(p_payload->>'target_id','')::uuid;
  r jsonb := coalesce(p_payload->'record','{}');
  u jsonb := coalesce(p_payload->'unit','{}');
  items jsonb := coalesce(p_payload->'items','[]');
  bid uuid := nullif(p_payload->>'book_id','')::uuid;
  n int; n_items int := 0;
begin
  if not (select private.is_parent()) then raise exception '부모만 확정할 수 있습니다' using errcode = '42501'; end if;
  perform 1 from public.study_scans where id = any(p_scans) order by id for update;
  get diagnostics n = row_count;
  if n = 0 or n <> cardinality(p_scans) then raise exception '없는 스캔이 있습니다. 새로고침해 주세요' using errcode = 'P0002'; end if;
  if t is null or t not in ('assessment','event','book_unit','none') then raise exception '연결할 곳이 잘못되었습니다' using errcode = '22023'; end if;
  if jsonb_array_length(items) > 0 and t not in ('assessment','book_unit') then
    raise exception '문항은 시험이나 문제집에만 넣을 수 있습니다' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(items) i where nullif(i->>'scan_id','') is null or not ((i->>'scan_id')::uuid = any(p_scans))) then
    raise exception '문항의 스캔이 묶음에 없습니다' using errcode = '22023'; end if;

  if t = 'assessment' then
    if tid is null then
      insert into public.study_assessments (series_key,title,taken_on,subject,org,score,max_score,percentile,rank_text,level_text,kid_visible)
      values (coalesce(r->>'series_key',''), r->>'title', (r->>'taken_on')::date, coalesce(r->>'subject',''), coalesce(r->>'org',''),
              (r->>'score')::numeric, (r->>'max_score')::numeric, (r->>'percentile')::numeric,
              coalesce(r->>'rank_text',''), coalesce(r->>'level_text',''), coalesce((r->>'kid_visible')::boolean,false))
      returning id into tid;
    elsif not exists (select 1 from public.study_assessments where id = tid) then raise exception '연결할 시험이 없습니다' using errcode = 'P0002'; end if;
  elsif t = 'event' then
    -- 가족 대시보드 성취에 증빙만 붙일 때는 ach_ref 로 이어 주는 행을 하나만 둔다
    if tid is null and nullif(p_payload->>'ach_ref','') is not null then
      select id into tid from public.study_events where ach_ref = p_payload->>'ach_ref' order by created_at limit 1;
    end if;
    if tid is null then
      insert into public.study_events (event_date,kind,title,org,subject,result_text,summary,ach_ref,kid_visible)
      values ((r->>'event_date')::date, coalesce(nullif(r->>'kind',''),'other'), r->>'title', coalesce(r->>'org',''), coalesce(r->>'subject',''),
              coalesce(r->>'result_text',''), coalesce(r->>'summary',''), nullif(p_payload->>'ach_ref',''), coalesce((r->>'kid_visible')::boolean,true))
      returning id into tid;
    elsif not exists (select 1 from public.study_events where id = tid) then raise exception '연결할 기록이 없습니다' using errcode = 'P0002'; end if;
  elsif t = 'book_unit' then
    if not exists (select 1 from public.study_books where id = bid) then raise exception '연결할 문제집이 없습니다' using errcode = 'P0002'; end if;
    tid := nullif(u->>'id','')::uuid;
    if tid is null then
      insert into public.study_book_units (book_id, idx, title, total_q, correct_q, done_on)
      values (bid, (select coalesce(max(idx)+1,0) from public.study_book_units where book_id = bid), u->>'title',
              (u->>'total_q')::int, (u->>'correct_q')::int, (p_payload->>'taken_on')::date)
      returning id into tid;
    else
      -- 비워 둔 값은 기존 값을 그대로 둔다
      update public.study_book_units set total_q = coalesce((u->>'total_q')::int, total_q), correct_q = coalesce((u->>'correct_q')::int, correct_q)
       where id = tid and book_id = bid;
      if not found then raise exception '연결할 단원이 없습니다' using errcode = 'P0002'; end if;
    end if;
  end if;

  delete from public.study_items where scan_id = any(p_scans);
  insert into public.study_items (assessment_id, book_unit_id, scan_id, q_no, unit, qtype, points, earned, result, error_cause, note)
  select case when t = 'assessment' then tid end, case when t = 'book_unit' then tid end, (i->>'scan_id')::uuid,
         coalesce(i->>'q_no',''), coalesce(i->>'unit',''), coalesce(i->>'qtype',''), (i->>'points')::numeric, (i->>'earned')::numeric,
         i->>'result', nullif(i->>'error_cause',''), coalesce(i->>'note','')
    from jsonb_array_elements(items) i;
  get diagnostics n_items = row_count;

  update public.study_scans set
    assessment_id = case when t = 'assessment' then tid end,
    event_id = case when t = 'event' then tid end,
    book_id = case when t = 'book_unit' then bid end,
    kind = coalesce(nullif(p_payload->>'kind',''), kind),
    taken_on = coalesce((p_payload->>'taken_on')::date, taken_on),
    kid_visible = coalesce((p_payload->>'kid_visible')::boolean, false),
    status = 'confirmed', reviewed_by = private.member_key(), reviewed_at = now()
  where id = any(p_scans);
  return jsonb_build_object('target', t, 'id', tid, 'items', n_items);
end $$;
revoke all on function public.study_confirm_scans(uuid[], jsonb) from public, anon;
grant execute on function public.study_confirm_scans(uuid[], jsonb) to authenticated;
