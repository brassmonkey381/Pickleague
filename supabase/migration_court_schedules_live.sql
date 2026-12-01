-- migration_court_schedules_live.sql (PKL-097)
-- Brian 2026-12-01: "hold back on 'nearby events' and scheduled time nearby until a later build so I can take the
-- actual time to curate and organize better". Court weekly sessions get a launch switch like outside events:
-- app_settings.court_schedules_live, default false. While it is off, list_court_sessions and nearby_court_schedules
-- return nothing to players (build 15 then shows a court page with no Weekly schedule, only the Suggest link, with no
-- app update), and the new court_schedules_visible() tells the app to hide the section and its link too.
-- Godmode still sees sessions on court pages, to check the curation. Nothing is deleted: court_sessions, sources,
-- proposals, Admin Schedules and the Monday page check keep working.
-- To launch:
--   update public.app_settings set value = 'true'::jsonb, updated_at = now() where key = 'court_schedules_live';
-- Safe to re-run (a re-run keeps whatever the switch was set to).
-- Run: supabase db query --linked -f supabase/migration_court_schedules_live.sql

insert into public.app_settings (key, value) values ('court_schedules_live', 'false'::jsonb)
on conflict (key) do nothing;

create or replace function public._pl_court_schedules_live()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'court_schedules_live'), false)
$$;
revoke all on function public._pl_court_schedules_live() from public, anon, authenticated;

-- Players see weekly sessions only once the switch is on; godmode always does.
create or replace function public._pl_court_schedules_shown()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and (public._pl_court_schedules_live() or coalesce(public.is_godmode_user(auth.uid()), false))
$$;
revoke all on function public._pl_court_schedules_shown() from public, anon, authenticated;

create or replace function public.court_schedules_visible()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public._pl_court_schedules_shown()
$$;
revoke all on function public.court_schedules_visible() from public, anon;
grant execute on function public.court_schedules_visible() to authenticated;

-- Same bodies as migration_court_schedules.sql, plus the switch.
create or replace function public.list_court_sessions(p_venue_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public._pl_court_session_json(s) order by s.start_time, s.title), '[]'::jsonb)
    from public.court_sessions s
   where public._pl_court_schedules_shown()
     and s.venue_id = p_venue_id
     and public._pl_court_session_listed(s)
$$;
revoke all on function public.list_court_sessions(text) from public, anon;
grant execute on function public.list_court_sessions(text) to authenticated;

create or replace function public.nearby_court_schedules()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select h.lat, h.lng from public.profile_home_locations h where h.profile_id = auth.uid()
  ), courts as (
    select v.id, v.name, v.city, count(*)::int as n,
           (select public.haversine_meters(m.lat, m.lng, v.lat, v.lng) from me m) as meters
      from public.court_sessions s
      join public.venues v on v.id = s.venue_id
     where public._pl_court_schedules_shown()
       and public._pl_court_session_listed(s)
     group by v.id, v.name, v.city, v.lat, v.lng
  ), near as (
    select * from courts where meters is null or meters <= 40000
  )
  select jsonb_build_object(
    'court_count', (select count(*) from near),
    'session_count', (select coalesce(sum(n), 0) from near),
    'courts', coalesce((
      select jsonb_agg(jsonb_build_object('venue_id', c.id, 'name', c.name, 'city', c.city, 'session_count', c.n)
                       order by c.meters nulls last, c.name)
        from near c), '[]'::jsonb))
$$;
revoke all on function public.nearby_court_schedules() from public, anon;
grant execute on function public.nearby_court_schedules() to authenticated;
