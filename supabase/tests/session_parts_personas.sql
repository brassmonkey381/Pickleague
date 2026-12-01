-- ============================================================
-- Session parts persona tests (PKL-098, migration_session_parts.sql): change
-- a session's mode mid-session and fix a part after.
--
-- NOT runnable on its own: build-session-parts-test.mjs puts, at the marker
-- line below, migration_session_parts.sql twice (it must be re-runnable) and
-- then migration_rls_hardening_2026q3.sql. Everything runs inside the
-- begin / rollback below, so the linked (live) database is left untouched:
--   node supabase/tests/build-session-parts-test.mjs <out.sql>
--   (from the linked checkout) supabase db query --linked -f <out.sql> -o csv
-- Every row should read ok = true; the first row is the summary.
-- Needs live already: play sessions with validity and history, session
-- drills (migration_session_drills.sql).
--
-- Personas (temporary accounts made inside the transaction):
--   PA  Brian's case: an auto check-in's open play, 70 minutes in, the last
--       60 of them drilling (SA, open)
--   PB  switches mode now, 30 minutes into open play (SB, open)
--   PC  fixes a past session: SC ran 2 hours, ended an hour ago; drilled in
--       its middle hour. SD is discarded, SG has a logged drill, SH ended
--       8 days ago
--   PM  PC's opponent
--   PX  a stranger
-- now() is the transaction's start, so every "now" below is the same instant.
-- ============================================================

begin;

alter default privileges for role postgres grant execute on functions to public;

-- ════ Harness ════════════════════════════════════════════════════════════
create temp table _results (n serial primary key, test text not null, ok boolean not null, detail text);
grant select, insert on _results to authenticated, anon;
grant usage on sequence _results_n_seq to authenticated, anon;

create temp table _p (k text primary key, id uuid not null);
insert into _p values
  ('PA', 'a9f00000-0000-4000-8000-000000000001'), ('PB', 'a9f00000-0000-4000-8000-000000000002'),
  ('PC', 'a9f00000-0000-4000-8000-000000000003'), ('PX', 'a9f00000-0000-4000-8000-000000000004'),
  ('PM', 'a9f00000-0000-4000-8000-000000000005');
grant select on _p to authenticated, anon;

create temp table _s (k text primary key, id uuid not null);
insert into _s values
  ('SA', 'a9f10000-0000-4000-8000-00000000000a'), ('SB', 'a9f10000-0000-4000-8000-00000000000b'),
  ('SC', 'a9f10000-0000-4000-8000-00000000000c'), ('SD', 'a9f10000-0000-4000-8000-00000000000d'),
  ('SG', 'a9f10000-0000-4000-8000-000000000010'), ('SH', 'a9f10000-0000-4000-8000-000000000011');
grant select on _s to authenticated, anon;

create function pg_temp.p(text) returns uuid language sql stable as $$ select id from _p where k = $1 $$;
create function pg_temp.s(text) returns uuid language sql stable as $$ select id from _s where k = $1 $$;
create function pg_temp.ok(p_test text, p_ok boolean, p_detail text default null) returns void
language sql as $$ insert into _results (test, ok, detail) values (p_test, coalesce(p_ok, false), p_detail) $$;

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- relabel_play_part as persona k; {"error": ...} when it raised.
create function pg_temp.relabel(k text, p_id uuid, p_mode text, p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.as_user(pg_temp.p(k));
  begin
    j := public.relabel_play_part(p_id, p_mode, p_from, p_to);
  exception when others then
    j := jsonb_build_object('error', sqlerrm);
  end;
  perform pg_temp.as_admin();
  return j;
end $$;

-- log_session_drill as persona k (2 facets, 20 characters).
create function pg_temp.log(k text, p_session uuid) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.as_user(pg_temp.p(k));
  begin
    select to_jsonb(r) into j from public.log_session_drill(p_session, 4, 5, null, null, null, 'twenty chars exactly') r;
  exception when others then
    j := jsonb_build_object('error', sqlerrm);
  end;
  perform pg_temp.as_admin();
  return j;
end $$;

create function pg_temp.parts(k text, p_session uuid) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.as_user(pg_temp.p(k));
  j := public.my_visit_parts(p_session);
  perform pg_temp.as_admin();
  return j;
end $$;

-- @@MIGRATION@@

create function pg_temp.visit_rows(p_visit uuid) returns bigint language sql stable as $$
  select count(*) from public.play_sessions where visit_id = p_visit $$;


-- ════ Setup ══════════════════════════════════════════════════════════════
do $$
declare
  v_drill uuid;
begin
  perform pg_temp.as_admin();
  insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
  select id, 'psp-' || lower(k) || '@pickleague.test', jsonb_build_object('full_name', 'PSP Player ' || k), now()
    from _p;
  insert into public.leagues (id, name, is_open, created_by)
  values ('b9f00000-0000-4000-8000-000000000001', 'PSP Parts League', true, pg_temp.p('PC'));
  insert into public.league_members (league_id, user_id, role) values
    ('b9f00000-0000-4000-8000-000000000001', pg_temp.p('PC'), 'admin'),
    ('b9f00000-0000-4000-8000-000000000001', pg_temp.p('PM'), 'member')
  on conflict do nothing;

  insert into public.play_sessions (id, user_id, kind, started_at) values
    (pg_temp.s('SA'), pg_temp.p('PA'), 'open_play', now() - interval '70 minutes');
  insert into public.play_sessions (id, user_id, kind, started_at) values
    (pg_temp.s('SB'), pg_temp.p('PB'), 'open_play', now() - interval '30 minutes');
  -- PC, oldest first.
  insert into public.play_sessions (id, user_id, kind, started_at, ended_at) values
    (pg_temp.s('SH'), pg_temp.p('PC'), 'open_play', now() - interval '8 days 1 hour', now() - interval '8 days');
  insert into public.play_sessions (id, user_id, kind, started_at, ended_at, discarded_at) values
    (pg_temp.s('SD'), pg_temp.p('PC'), 'open_play', now() - interval '3 days 1 hour', now() - interval '3 days', now());
  insert into public.play_sessions (id, user_id, kind, started_at, ended_at) values
    (pg_temp.s('SG'), pg_temp.p('PC'), 'open_play', now() - interval '2 days 1 hour', now() - interval '2 days');
  insert into public.play_sessions (id, user_id, kind, started_at, ended_at) values
    (pg_temp.s('SC'), pg_temp.p('PC'), 'open_play', now() - interval '3 hours', now() - interval '1 hour');
  -- A match PC recorded 45 minutes into SC, linked to it (its drilling hour).
  insert into public.matches (league_id, player1_id, player2_id, player1_score, player2_score, match_type,
                              winner_id, winner_team, status, confirm_deadline,
                              team1_confirmed_by, team2_confirmed_by, play_session_id, created_at)
  values ('b9f00000-0000-4000-8000-000000000001', pg_temp.p('PC'), pg_temp.p('PM'), 11, 5, 'singles',
          pg_temp.p('PC'), 'team1', 'pending', now() + interval '1 hour',
          pg_temp.p('PC'), null, pg_temp.s('SC'), now() - interval '2 hours 15 minutes');
exception when others then
  perform pg_temp.as_admin();
  perform pg_temp.ok('SETUP crashed', false, sqlerrm);
end $$;
-- SG gets its drill (a logged one: source_id set).
do $$
begin
  perform pg_temp.ok('SETUP SG logged', (pg_temp.log('PC', pg_temp.s('SG')) ->> 'success')::boolean);
end $$;


-- ════ P1 installed ═══════════════════════════════════════════════════════
do $$
begin
  perform pg_temp.ok('P1 relabel_play_part and my_visit_parts: signed in yes, signed out no',
    has_function_privilege('authenticated', 'public.relabel_play_part(uuid,text,timestamptz,timestamptz)', 'execute')
    and not has_function_privilege('anon', 'public.relabel_play_part(uuid,text,timestamptz,timestamptz)', 'execute')
    and has_function_privilege('authenticated', 'public.my_visit_parts(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.my_visit_parts(uuid)', 'execute'));
  perform pg_temp.ok('P1 the triggers stay internal',
    not has_function_privilege('authenticated', 'public._pl_drill_one_per_visit()', 'execute')
    and not has_function_privilege('authenticated', 'public._pl_play_sessions_visit()', 'execute'));
  perform pg_temp.ok('P1 every session has a visit; a new one is its own',
    not exists (select 1 from public.play_sessions where visit_id is null)
    and (select visit_id = id from public.play_sessions where id = pg_temp.s('SA')));
exception when others then
  perform pg_temp.as_admin();
  perform pg_temp.ok('P1 block crashed', false, sqlerrm);
end $$;


-- ════ P2 Brian's case: the last 60 minutes of a live session were drilling ═
do $$
declare
  j jsonb;
  live public.play_sessions;
  head public.play_sessions;
begin
  j := pg_temp.relabel('PA', pg_temp.s('SA'), 'drill', now() - interval '60 minutes');
  select * into live from public.play_sessions where id = pg_temp.s('SA');
  select * into head from public.play_sessions where visit_id = pg_temp.s('SA') and id <> pg_temp.s('SA');
  perform pg_temp.ok('P2 the live part keeps its id and becomes the drill, from 60 minutes ago',
    (j ->> 'success')::boolean and (j ->> 'part_id')::uuid = live.id
    and live.kind = 'drill' and live.ended_at is null and live.started_at = now() - interval '60 minutes', j::text);
  perform pg_temp.ok('P2 the first 10 minutes stay open play, ended, same visit',
    head.kind = 'open_play' and head.started_at = now() - interval '70 minutes'
    and head.ended_at = now() - interval '60 minutes', to_jsonb(head)::text);
  perform pg_temp.ok('P2 my_visit_parts lists both, oldest first',
    jsonb_array_length(pg_temp.parts('PA', pg_temp.s('SA')) -> 'parts') = 2
    and (pg_temp.parts('PA', pg_temp.s('SA')) -> 'parts' -> 0 ->> 'kind') = 'open_play');
  perform pg_temp.ok('P2 the stranger can''t relabel it or read its parts',
    not (pg_temp.relabel('PX', pg_temp.s('SA'), 'open') ->> 'success')::boolean
    and pg_temp.parts('PX', pg_temp.s('SA')) is null);
exception when others then
  perform pg_temp.as_admin();
  perform pg_temp.ok('P2 block crashed', false, sqlerrm);
end $$;


-- ════ P3 Switch mode now on the island ═══════════════════════════════════
do $$
declare
  j jsonb;
  live public.play_sessions;
begin
  j := pg_temp.relabel('PB', pg_temp.s('SB'), 'closed', now());
  select * into live from public.play_sessions where id = pg_temp.s('SB');
  perform pg_temp.ok('P3 closed group from now on; the 30 minutes before stay open play',
    (j ->> 'success')::boolean and live.kind = 'open_play' and live.play_mode = 'closed'
    and live.started_at = now() and pg_temp.visit_rows(pg_temp.s('SB')) = 2, j::text);
  -- And straight back: the two join again.
  j := pg_temp.relabel('PB', pg_temp.s('SB'), 'open', now());
  select * into live from public.play_sessions where id = pg_temp.s('SB');
  perform pg_temp.ok('P3 switching back to open play joins the parts into the live one',
    (j ->> 'success')::boolean and pg_temp.visit_rows(pg_temp.s('SB')) = 1
    and live.started_at = now() - interval '30 minutes' and live.play_mode = 'open', to_jsonb(live)::text);
exception when others then
  perform pg_temp.as_admin();
  perform pg_temp.ok('P3 block crashed', false, sqlerrm);
end $$;


-- ════ P4 a past session's middle hour was drilling ═══════════════════════
do $$
declare
  j jsonb;
  mid public.play_sessions;
  tail public.play_sessions;
  v_match uuid;
begin
  j := pg_temp.relabel('PC', pg_temp.s('SC'), 'drill', now() - interval '2 hours 30 minutes', now() - interval '1 hour 30 minutes');
  select * into mid from public.play_sessions where id = (j ->> 'part_id')::uuid;
  select * into tail from public.play_sessions where id = pg_temp.s('SC');
  select play_session_id into v_match from public.matches where league_id = 'b9f00000-0000-4000-8000-000000000001';
  perform pg_temp.ok('P4 three parts: open, drill (its hour), open',
    (j ->> 'success')::boolean and pg_temp.visit_rows(pg_temp.s('SC')) = 3
    and mid.kind = 'drill' and mid.started_at = now() - interval '2 hours 30 minutes'
    and mid.ended_at = now() - interval '1 hour 30 minutes'
    and tail.kind = 'open_play' and tail.started_at = now() - interval '1 hour 30 minutes', j::text);
  perform pg_temp.ok('P4 the match follows the part it was recorded in', v_match = mid.id, v_match::text);
  perform pg_temp.ok('P4 the drill part counts through that match',
    (select valid from public.play_sessions where id = mid.id));

  -- One drill per visit: log it on the drill part, then try the first part.
  perform pg_temp.ok('P4 the drill part logs its drill', (pg_temp.log('PC', mid.id) ->> 'success')::boolean);
  j := pg_temp.log('PC', (select id from public.play_sessions where visit_id = pg_temp.s('SC') order by started_at limit 1));
  perform pg_temp.ok('P4 a second drill in the same visit is refused, with why',
    not (j ->> 'success')::boolean and (j ->> 'message') like 'You already logged a drill for another part%', j::text);
  perform pg_temp.ok('P4 the part with its drill can''t be relabelled',
    not (pg_temp.relabel('PC', mid.id, 'open') ->> 'success')::boolean);
exception when others then
  perform pg_temp.as_admin();
  perform pg_temp.ok('P4 block crashed', false, sqlerrm);
end $$;


-- ════ P5 snapping and refusals ═══════════════════════════════════════════
do $$
declare
  j jsonb;
begin
  perform pg_temp.ok('P5 a part with a logged drill is refused',
    not (pg_temp.relabel('PC', pg_temp.s('SG'), 'open') ->> 'success')::boolean);
  perform pg_temp.ok('P5 a discarded session is refused',
    not (pg_temp.relabel('PC', pg_temp.s('SD'), 'drill') ->> 'success')::boolean);
  perform pg_temp.ok('P5 8 days ago is refused',
    (pg_temp.relabel('PC', pg_temp.s('SH'), 'drill') ->> 'message') like '%more than 7 days ago%');
  perform pg_temp.ok('P5 an unknown mode is refused',
    not (pg_temp.relabel('PC', pg_temp.s('SC'), 'match') ->> 'success')::boolean);
  -- The live drill from P2: from 2 minutes after its start = the whole part (no 2-minute piece).
  j := pg_temp.relabel('PA', pg_temp.s('SA'), 'closed', now() - interval '58 minutes');
  perform pg_temp.ok('P5 a piece under 5 minutes is never left behind',
    (j ->> 'success')::boolean
    and (select started_at from public.play_sessions where id = pg_temp.s('SA')) = now() - interval '60 minutes'
    and pg_temp.visit_rows(pg_temp.s('SA')) = 2, j::text);
  -- A finished 3-minute range inside SC's last part (90 to 60 minutes ago).
  j := pg_temp.relabel('PC', pg_temp.s('SC'), 'drill', now() - interval '80 minutes', now() - interval '77 minutes');
  perform pg_temp.ok('P5 a finished range under 5 minutes is refused',
    not (j ->> 'success')::boolean and (j ->> 'message') = 'A part needs 5 minutes or more.', j::text);
exception when others then
  perform pg_temp.as_admin();
  perform pg_temp.ok('P5 block crashed', false, sqlerrm);
end $$;


-- ════ Results ════════════════════════════════════════════════════════════
select test, ok, detail
  from (
    select 0 as n,
           'SUMMARY: ' || count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' as test,
           bool_and(ok) as ok, null::text as detail
      from _results
    union all
    select n, test, ok, detail from _results
  ) x
 order by n;

rollback;
