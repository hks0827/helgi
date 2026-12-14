-- 헬기 클라우드 동기화 스키마.
-- Supabase 대시보드 > SQL Editor에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전하다.
--
-- 앱의 IndexedDB 테이블(gyms, exercises, equipment, sessions, entries, sets, checkins, inbody)의 행을
-- 그대로 jsonb로 저장한다. 앱 스키마가 바뀌어도 서버 마이그레이션이 필요 없고,
-- 사람이나 Claude가 읽기 쉬운 형태는 아래 뷰(helgi_log 등)로 제공한다.

create sequence if not exists public.helgi_rows_seq;

create table if not exists public.helgi_rows (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  -- 쓰기마다 새로 매기는 번호. 기기는 마지막으로 받은 seq 이후만 받아 간다.
  seq        bigint      not null default nextval('public.helgi_rows_seq'),
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);

-- 앱이 쓰는 테이블 이름만 받는다. 앱에 테이블이 늘면 이 목록을 고치고 이 파일을 다시 실행한다.
-- (2026-12-14 checkins, inbody 추가, 2026-12-15 targets 추가)
alter table public.helgi_rows drop constraint if exists helgi_rows_tbl_check;
alter table public.helgi_rows add constraint helgi_rows_tbl_check
  check (tbl in ('gyms', 'exercises', 'equipment', 'sessions', 'entries', 'sets', 'checkins', 'inbody', 'targets'));

create index if not exists helgi_rows_user_seq on public.helgi_rows (user_id, seq);
create index if not exists helgi_rows_user_tbl on public.helgi_rows (user_id, tbl) where not deleted;

create or replace function public.helgi_rows_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.seq := nextval('public.helgi_rows_seq');
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists helgi_rows_touch on public.helgi_rows;
create trigger helgi_rows_touch before insert or update on public.helgi_rows
for each row execute function public.helgi_rows_touch();

alter table public.helgi_rows enable row level security;

drop policy if exists "helgi_rows owner" on public.helgi_rows;
create policy "helgi_rows owner" on public.helgi_rows
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.helgi_rows to authenticated;
grant usage on sequence public.helgi_rows_seq to authenticated;

-- 읽기용 뷰. 호출한 사용자의 권한(RLS)으로 실행된다.

-- 세트 단위로 펼친 운동 기록. 코치 기능과 Claude 분석의 기본 재료.
create or replace view public.helgi_log with (security_invoker = true) as
select
  (s.data ->> 'date')::date                   as date,
  s.data ->> 'slot'                           as slot,
  g.data ->> 'name'                           as gym,
  x.data ->> 'name'                           as exercise,
  x.data ->> 'bodyPart'                       as body_part,
  q.data ->> 'loadType'                       as load_type,
  e.data ->> 'status'                         as status,
  (e.data ->> 'order')::int                   as entry_order,
  (st.data ->> 'index')::int + 1              as set_no,
  (st.data ->> 'weight')::numeric             as weight,
  st.data ->> 'unit'                          as unit,
  (st.data ->> 'pin')::numeric                as pin,
  (st.data ->> 'level')::numeric              as level,
  (st.data ->> 'durationSec')::int            as duration_sec,
  (st.data ->> 'reps')::int                   as reps,
  st.data ->> 'side'                          as side,
  e.data ->> 'painArea'                       as pain_area,
  e.data ->> 'note'                           as entry_note,
  s.data ->> 'note'                           as session_note,
  s.id                                        as session_id,
  e.id                                        as entry_id,
  s.user_id
from public.helgi_rows s
join public.helgi_rows e
  on e.user_id = s.user_id and e.tbl = 'entries' and not e.deleted and e.data ->> 'sessionId' = s.id
left join public.helgi_rows q
  on q.user_id = s.user_id and q.tbl = 'equipment' and q.id = e.data ->> 'equipmentId'
left join public.helgi_rows x
  on x.user_id = s.user_id and x.tbl = 'exercises' and x.id = q.data ->> 'exerciseId'
left join public.helgi_rows g
  on g.user_id = s.user_id and g.tbl = 'gyms' and g.id = s.data ->> 'gymId'
left join public.helgi_rows st
  on st.user_id = s.user_id and st.tbl = 'sets' and not st.deleted and st.data ->> 'entryId' = e.id
where s.tbl = 'sessions' and not s.deleted;

-- 헬스장별 기구 목록(단위 포함).
create or replace view public.helgi_catalog with (security_invoker = true) as
select
  g.data ->> 'name'                           as gym,
  x.data ->> 'name'                           as exercise,
  x.data ->> 'bodyPart'                       as body_part,
  q.data ->> 'loadType'                       as load_type,
  (q.data ->> 'step')::numeric                as step,
  (q.data ->> 'active')::boolean              as active,
  x.data -> 'aliases'                         as aliases,
  q.id                                        as equipment_id,
  q.user_id
from public.helgi_rows q
join public.helgi_rows g on g.user_id = q.user_id and g.tbl = 'gyms' and g.id = q.data ->> 'gymId' and not g.deleted
join public.helgi_rows x on x.user_id = q.user_id and x.tbl = 'exercises' and x.id = q.data ->> 'exerciseId' and not x.deleted
where q.tbl = 'equipment' and not q.deleted;

-- 운동 종료 체감 기록(수면, 피로, 근육통, 통증). pains는 [{area, score, nextDay?, nextDayScore?}].
create or replace view public.helgi_checkins with (security_invoker = true) as
select
  (c.data ->> 'date')::date                   as date,
  s.data ->> 'slot'                           as slot,
  g.data ->> 'name'                           as gym,
  (c.data ->> 'condition')::int               as condition,
  (c.data ->> 'sleepHours')::numeric          as sleep_hours,
  (c.data ->> 'fatigue')::int                 as fatigue,
  (c.data ->> 'soreness')::int                as soreness,
  c.data -> 'sorenessAreas'                   as soreness_areas,
  c.data -> 'pains'                           as pains,
  c.data ->> 'note'                           as note,
  c.data ->> 'sessionId'                      as session_id,
  c.user_id
from public.helgi_rows c
left join public.helgi_rows s on s.user_id = c.user_id and s.tbl = 'sessions' and s.id = c.data ->> 'sessionId' and not s.deleted
left join public.helgi_rows g on g.user_id = c.user_id and g.tbl = 'gyms' and g.id = s.data ->> 'gymId'
where c.tbl = 'checkins' and not c.deleted;

-- 체성분(인바디) 측정. segments는 부위별 근육량 {leftArm, rightArm, trunk, leftLeg, rightLeg}(kg).
create or replace view public.helgi_inbody with (security_invoker = true) as
select
  (b.data ->> 'date')::date                   as date,
  (b.data ->> 'weightKg')::numeric            as weight_kg,
  (b.data ->> 'skeletalMuscleKg')::numeric    as skeletal_muscle_kg,
  (b.data ->> 'bodyFatKg')::numeric           as body_fat_kg,
  (b.data ->> 'bodyFatPct')::numeric          as body_fat_pct,
  b.data -> 'segments'                        as segments,
  b.data -> 'conditions'                      as conditions,
  b.data ->> 'note'                           as note,
  b.id,
  b.user_id
from public.helgi_rows b
where b.tbl = 'inbody' and not b.deleted;

grant select on public.helgi_log, public.helgi_catalog, public.helgi_checkins, public.helgi_inbody to authenticated;
