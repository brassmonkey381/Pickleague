-- migration_checkin_bonus_taken_back.sql (2026-11-29, bug hunt cross-app #3, Doggle B3 in reverse)
--
-- "Checked in and played" (+25 once a day) counted a check-in the player took back. A taken-back
-- check-in (venue_checkins.taken_back_at set) never happened as far as rewards go, so it no longer
-- qualifies. Only change: "and c.taken_back_at is null" in the exists() check. The body is otherwise
-- the live one from migration_fair_rewards.sql (the only definition). The trigger is unchanged.
--
-- Apply: state/checkin-bonus-apply.ps1 (trial in a rolled-back transaction, apply, confirm).

create or replace function public._grant_checkin_match_bonus()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid;
  v_at   timestamptz := coalesce(new.played_at, now());
  v_tz   text;
  v_day  date;
  v_pay  integer;
  v_rows integer;
begin
  if coalesce(new.status, 'completed') <> 'completed' then return new; end if;

  for v_uid in
    select distinct u from unnest(array[new.player1_id, new.partner1_id, new.player2_id, new.partner2_id]) u
     where u is not null
  loop
    begin
      continue when not exists (
        select 1 from public.venue_checkins c
         where c.user_id = v_uid
           and c.taken_back_at is null
           and c.checked_in_at between v_at - interval '4 hours' and v_at + interval '15 minutes');
      v_tz  := public._pickleague_tz_for(v_uid);
      v_day := (v_at at time zone v_tz)::date;
      -- Today's (or yesterday's late) match only: no back-filled days.
      continue when v_day < (now() at time zone v_tz)::date - 1;
      v_pay := least(25, public._pl_play_cap_left(v_uid));
      continue when v_pay <= 0;
      insert into public.checkin_match_grants (user_id, play_date, match_id)
      values (v_uid, v_day, new.id)
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      continue when v_rows = 0;
      update public.profiles set pickles = coalesce(pickles, 0) + v_pay where id = v_uid;
      begin
        perform public._notify_user(
          v_uid,
          format('🥒 +%s pickles for showing up!', v_pay),
          format('You checked in and played: %s 🥒.', v_pay),
          v_uid,
          'shop'
        );
      exception when others then null;
      end;
    exception when others then null;
    end;
  end loop;
  return new;
end $$;
revoke execute on function public._grant_checkin_match_bonus() from public, anon, authenticated;
