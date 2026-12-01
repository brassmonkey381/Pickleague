-- ============================================================
-- Session parts: change a session's mode mid-session and fix it after
-- (PKL-098, 2026-11-30). Brian: "I came into an auto checked in session and
-- it turned out to be impromptu drilling. I wanted to enter that I had been
-- drilling for an hour, but I was in open play mode the whole time. I
-- switched to drilling and I had no option to actually enter a review for an
-- impromptu drill session. Please give more flexibility during sessions for
-- drills, open play, closed play, and the entering options for each in
-- retrospect."
--
-- A visit (one stay at the courts, one check-in) is now made of parts. Each
-- part is a play_sessions row with its own mode and times; the parts of one
-- visit share play_sessions.visit_id. Everything that already works on a
-- session (validity, Add a match, Log a drill, Discard, Play history) works on
-- a part unchanged.
--
--   1. play_sessions.visit_id (new): the visit a part belongs to. A new
--      session starts its own visit (visit_id = id); a part split off keeps
--      its visit. Existing rows are backfilled to their own id.
--      play_sessions.play_mode (new): 'open' or 'closed' for an open-play
--      part (null: not said, read as open play), null for any other kind.
--   2. relabel_play_part(p_id, p_mode, p_from, p_to), new: the owner gives
--      [p_from, p_to) of one part the mode 'open', 'closed' or 'drill'
--      (p_from null: the part's start; p_to null: its end, or "until now and
--      on" for the live part). The part splits around that range:
--        * the part's own row keeps the piece that holds its end, so the live
--          part keeps its id, its check-in and its island; the pieces before
--          (and, for a range in the middle, the range itself) become new rows
--          of the same visit,
--        * a piece under 5 minutes is never left behind (the range grows to
--          take it), and a finished range needs 5 minutes or more,
--        * matches linked to the part follow the piece they were recorded in,
--        * neighbouring parts left with the same mode join back into one,
--        * every part of the visit is judged again.
--      Refused (success = false, with why): someone else's or an unknown
--      session, a discarded one, a group (event or tournament) session, a
--      part with its drill or match (source_id set: a logged or scheduled
--      drill, a scheduled match), more than 7 days after it ended, an unknown
--      mode, or a finished range under 5 minutes.
--      Returns {success, message, part_id (the relabelled part), visit_id}.
--      "Switch mode" on the island is this with p_from = now: the visit and
--      its check-in carry on.
--   3. my_visit_parts(p_session): the parts of the visit one of my sessions
--      belongs to, oldest first, with whether each has a logged drill.
--   4. One drill per visit: a drill logged for a part (log_session_drill) is
--      refused when another part of the same visit has one, so splitting a
--      visit never pays for the same drilling twice. A trigger on
--      drill_sessions, so log_session_drill is not replaced; its refusal
--      reaches the review sheet as log_session_drill's message.
--   5. _pl_play_sessions_no_overlap skips the pieces relabel_play_part
--      inserts (they sit inside the part they came from, by construction).
--
-- Replaced from their latest files:
--   _pl_play_sessions_no_overlap (migration_validity_rules.sql, its only definition).
-- Re-runnable. Grants relabel_play_part and my_visit_parts to authenticated
-- and adds them to the allowlist in migration_rls_hardening_2026q3.sql.
-- Apply:  supabase db query --linked -f supabase/migration_session_parts.sql
-- ============================================================


-- ── 1. Visits and modes ────────────────────────────────────────────────────
alter table public.play_sessions add column if not exists visit_id uuid;
alter table public.play_sessions add column if not exists play_mode text;
alter table public.play_sessions drop constraint if exists play_sessions_play_mode_check;
alter table public.play_sessions add constraint play_sessions_play_mode_check
  check (play_mode is null or (play_mode in ('open', 'closed') and kind = 'open_play'));
comment on column public.play_sessions.visit_id is
  'The visit this part belongs to (PKL-098): a new session starts its own (visit_id = id); relabel_play_part splits keep it.';
comment on column public.play_sessions.play_mode is
  'An open-play part''s mode: open or closed (null: not said, read as open play). Null for other kinds.';

update public.play_sessions set visit_id = id where visit_id is null;
create index if not exists play_sessions_visit_idx on public.play_sessions (visit_id, started_at);

create or replace function public._pl_play_sessions_visit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.visit_id := coalesce(new.visit_id, new.id);
  if new.kind <> 'open_play' then new.play_mode := null; end if;
  return new;
end $$;
revoke all on function public._pl_play_sessions_visit() from public, anon, authenticated;

drop trigger if exists trg_play_sessions_visit on public.play_sessions;
create trigger trg_play_sessions_visit
  before insert or update of kind on public.play_sessions
  for each row execute function public._pl_play_sessions_visit();


-- ── 5. No overlap, except the pieces of a split ─────────────────────────────
-- From migration_validity_rules.sql. Changed: the pieces relabel_play_part
-- inserts (pl.parts_split set for its transaction) are left where they are.
create or replace function public._pl_play_sessions_no_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_floor timestamptz;
begin
  if coalesce(current_setting('pl.parts_split', true), '') = 'on' then return new; end if;
  select max(coalesce(s.ended_at, s.started_at)) into v_floor
    from public.play_sessions s
   where s.user_id = new.user_id and s.id <> new.id;
  if v_floor is not null and new.started_at < v_floor then
    new.started_at := v_floor;
  end if;
  if new.ended_at is not null and new.ended_at < new.started_at then
    new.ended_at := new.started_at;
  end if;
  return new;
end $$;
revoke all on function public._pl_play_sessions_no_overlap() from public, anon, authenticated;


-- ── 2. relabel_play_part ───────────────────────────────────────────────────
create or replace function public.relabel_play_part(
  p_id   uuid,
  p_mode text,
  p_from timestamptz default null,
  p_to   timestamptz default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  s       public.play_sessions;
  v_kind  text;
  v_pm    text;
  v_end   timestamptz;
  v_from  timestamptz;
  v_to    timestamptz;
  v_live  boolean;
  v_part  uuid;
  v_head  uuid;
  v_mid   uuid;
  prev    public.play_sessions;
  cur     public.play_sessions;
  v_keep  uuid;
  v_drop  uuid;
  v_merged boolean;
  r       record;
begin
  if v_uid is null then
    raise exception using message = 'You''re signed out. Sign in to Pickleague and try again.', hint = 'pl:auth.signed_out';
  end if;
  if p_mode is null or p_mode not in ('open', 'closed', 'drill') then
    return jsonb_build_object('success', false, 'message', 'Pick open play, closed group or drill.');
  end if;
  v_kind := case when p_mode = 'drill' then 'drill' else 'open_play' end;
  v_pm   := case when p_mode = 'drill' then null else p_mode end;

  perform pg_advisory_xact_lock(hashtext('parts:' || v_uid::text));
  select * into s from public.play_sessions ps where ps.id = p_id for update;
  if s.id is null or s.user_id <> v_uid then
    return jsonb_build_object('success', false, 'message', 'That play session isn''t in your history.');
  end if;
  if s.discarded_at is not null then
    return jsonb_build_object('success', false, 'message', 'You discarded this session, so it can''t be changed.');
  end if;
  if s.kind in ('event', 'tournament') then
    return jsonb_build_object('success', false, 'message',
      'A group session keeps its mode. End it, then start playing another way.');
  end if;
  if s.source_id is not null then
    return jsonb_build_object('success', false, 'message',
      case when s.kind = 'drill'
           then 'This part has its drill, so its mode and times stay as they are.'
           else 'This part was started from a scheduled match, so its mode stays.' end);
  end if;
  if s.ended_at is not null and s.ended_at < now() - interval '7 days' then
    return jsonb_build_object('success', false, 'message',
      'This session ended more than 7 days ago. Parts can be changed for 7 days after a session.');
  end if;

  v_end  := coalesce(s.ended_at, now());
  v_from := least(greatest(coalesce(p_from, s.started_at), s.started_at), v_end);
  v_to   := case when p_to is null then v_end else least(greatest(p_to, v_from), v_end) end;
  -- Never leave a piece under 5 minutes behind: the range takes it.
  if v_from - s.started_at < interval '5 minutes' then v_from := s.started_at; end if;
  if v_end - v_to < interval '5 minutes' then v_to := v_end; end if;
  v_live := s.ended_at is null and v_to = v_end;
  if not v_live and v_to - v_from < interval '5 minutes' then
    return jsonb_build_object('success', false, 'message', 'A part needs 5 minutes or more.');
  end if;

  if s.kind = v_kind and s.play_mode is not distinct from v_pm then
    return jsonb_build_object('success', true, 'message', 'No change', 'part_id', s.id, 'visit_id', s.visit_id);
  end if;

  perform set_config('pl.parts_split', 'on', true);
  if v_to = v_end then
    -- The range runs to the part's end: the part's own row becomes it, and
    -- the time before (if any) is a new piece in the old mode.
    if v_from > s.started_at then
      v_head := gen_random_uuid();
      update public.play_sessions ps set started_at = v_from, kind = v_kind, play_mode = v_pm where ps.id = s.id;
      insert into public.play_sessions (id, user_id, kind, play_mode, venue_id, started_at, ended_at, checkin_id, visit_id, at_court)
      values (v_head, s.user_id, s.kind, s.play_mode, s.venue_id, s.started_at, v_from, s.checkin_id, s.visit_id, s.at_court);
    else
      update public.play_sessions ps set kind = v_kind, play_mode = v_pm where ps.id = s.id;
    end if;
    v_part := s.id;
  else
    -- A range before the part's end: the part's row keeps the time after it,
    -- the range (and the time before it, if any) are new pieces.
    v_mid := gen_random_uuid();
    update public.play_sessions ps set started_at = v_to where ps.id = s.id;
    if v_from > s.started_at then
      v_head := gen_random_uuid();
      insert into public.play_sessions (id, user_id, kind, play_mode, venue_id, started_at, ended_at, checkin_id, visit_id, at_court)
      values (v_head, s.user_id, s.kind, s.play_mode, s.venue_id, s.started_at, v_from, s.checkin_id, s.visit_id, s.at_court);
    end if;
    insert into public.play_sessions (id, user_id, kind, play_mode, venue_id, started_at, ended_at, checkin_id, visit_id, at_court)
    values (v_mid, s.user_id, v_kind, v_pm, s.venue_id, v_from, v_to, s.checkin_id, s.visit_id, s.at_court);
    v_part := v_mid;
  end if;

  -- Matches linked to the part follow the piece they were recorded in.
  if v_head is not null then
    update public.matches m set play_session_id = v_head
     where m.play_session_id = s.id and m.created_at < v_from;
  end if;
  if v_mid is not null then
    update public.matches m set play_session_id = v_mid
     where m.play_session_id = s.id and m.created_at >= v_from and m.created_at < v_to;
  end if;

  -- Neighbours left with the same mode join back into one. The survivor is
  -- the live part, else the visit's first row (a check-in's own session),
  -- else the earlier one.
  loop
    v_merged := false;
    prev := null;
    for cur in
      select * from public.play_sessions ps
       where ps.visit_id = s.visit_id and ps.user_id = v_uid and ps.discarded_at is null
       order by ps.started_at, ps.id
    loop
      if prev.id is not null
         and prev.ended_at = cur.started_at
         and prev.kind = cur.kind and prev.play_mode is not distinct from cur.play_mode
         and prev.source_id is null and cur.source_id is null
         and prev.kind in ('open_play', 'drill') then
        if cur.ended_at is null or cur.id = s.visit_id then
          v_keep := cur.id; v_drop := prev.id;
        else
          v_keep := prev.id; v_drop := cur.id;
        end if;
        update public.matches m set play_session_id = v_keep where m.play_session_id = v_drop;
        delete from public.play_sessions ps where ps.id = v_drop;
        update public.play_sessions ps set started_at = prev.started_at, ended_at = cur.ended_at where ps.id = v_keep;
        if v_part = v_drop then v_part := v_keep; end if;
        v_merged := true;
        exit;
      end if;
      prev := cur;
    end loop;
    exit when not v_merged;
  end loop;
  perform set_config('pl.parts_split', '', true);

  for r in select ps.id from public.play_sessions ps where ps.visit_id = s.visit_id and ps.user_id = v_uid loop
    perform public._pl_refresh_session_validity(r.id);
  end loop;

  return jsonb_build_object('success', true, 'message', 'Changed', 'part_id', v_part, 'visit_id', s.visit_id);
end $$;
revoke execute on function public.relabel_play_part(uuid, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.relabel_play_part(uuid, text, timestamptz, timestamptz) to authenticated, service_role;


-- ── 3. my_visit_parts ──────────────────────────────────────────────────────
-- {visit_id, parts: [{id, kind, play_mode, source_id, started_at, ended_at,
--  valid, valid_reason, drill_logged}]}, oldest first; discarded parts left
-- out. Null when the session isn't mine.
create or replace function public.my_visit_parts(p_session uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_visit uuid;
begin
  if v_uid is null then
    raise exception using message = 'You''re signed out. Sign in to Pickleague and try again.', hint = 'pl:auth.signed_out';
  end if;
  select coalesce(ps.visit_id, ps.id) into v_visit
    from public.play_sessions ps where ps.id = p_session and ps.user_id = v_uid;
  if v_visit is null then return null; end if;
  return jsonb_build_object(
    'visit_id', v_visit,
    'parts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', ps.id, 'kind', ps.kind, 'play_mode', ps.play_mode, 'source_id', ps.source_id,
               'started_at', ps.started_at, 'ended_at', ps.ended_at,
               'valid', ps.valid, 'valid_reason', ps.valid_reason,
               'drill_logged', exists (select 1 from public.drill_sessions d where d.play_session_id = ps.id))
             order by ps.started_at, ps.id)
        from public.play_sessions ps
       where ps.user_id = v_uid and ps.discarded_at is null
         and (ps.visit_id = v_visit or ps.id = v_visit)), '[]'::jsonb));
end $$;
revoke execute on function public.my_visit_parts(uuid) from public, anon;
grant execute on function public.my_visit_parts(uuid) to authenticated, service_role;


-- ── 4. One drill per visit ─────────────────────────────────────────────────
create or replace function public._pl_drill_one_per_visit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.play_session_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.play_session_id is not distinct from old.play_session_id then return new; end if;
  if exists (
    select 1
      from public.play_sessions mine
      join public.play_sessions other on other.visit_id = mine.visit_id and other.id <> mine.id
      join public.drill_sessions d on d.play_session_id = other.id and d.id <> new.id
     where mine.id = new.play_session_id) then
    raise exception using
      message = 'You already logged a drill for another part of this session. One drill counts per session.';
  end if;
  return new;
end $$;
revoke all on function public._pl_drill_one_per_visit() from public, anon, authenticated;

drop trigger if exists trg_drill_sessions_one_per_visit on public.drill_sessions;
create trigger trg_drill_sessions_one_per_visit
  before insert or update of play_session_id on public.drill_sessions
  for each row execute function public._pl_drill_one_per_visit();
