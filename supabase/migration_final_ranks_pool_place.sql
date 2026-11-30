-- migration_final_ranks_pool_place.sql (2026-11-29, bug hunt #2, rulebook 0.3, PKL-090)
--   compute_tournament_final_ranks ordered the teams that missed the playoff by their overall group record, so with
--   uneven pools the stored places (5 A3, 6 A4, 7 B3) disagreed with what the app showed before close (5 A3, 6 B3,
--   7 A4). Now pool place comes first, then W-L, +/-, tie order and seed, the same as the app's poolFinishOrder.
--   Staged formats: an entrant's pool is the 'pool' round it played in (round robin = one group, unchanged).
--   MLP: pool place by pool_letter (no pools = one group, unchanged). Only when a playoff exists: a pool stage
--   alone keeps its old order (rulebook 0.6 covers that case and is unchanged). Nothing else changes; the body is the live
--   one from migration_playoff_shared_places.sql (PKL-085). Closed tournaments keep their stored places: this
--   recomputes nothing; a tournament gets its places when it closes, as before.
--   Apply after migration_mlp_standings_pool_only.sql (MLP pool places come from mlp_team_standings).
-- Apply: state/final-ranks-pool-place-apply.ps1 (trial rolled back, apply, confirm).

CREATE OR REPLACE FUNCTION public.compute_tournament_final_ranks(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rows   int;
  v_format text;
begin
  select format into v_format from tournaments where id = p_tournament_id;
  delete from tournament_final_ranks where tournament_id = p_tournament_id;

  -- Staged: round robin / pool play (+ optional playoff). PKL-037.
  if v_format in ('round_robin', 'pool_play') then
    with rr0 as (
      select * from public._pl_tournament_group_order(p_tournament_id)
    ),
    -- Bug hunt 11-29 #2 (rulebook 0.3): teams outside the playoff rank by pool place first, then W-L, then +/-,
    -- then tie order. Pool play: an entrant's pool is the 'pool' round it played in. Round robin has no pool
    -- rounds, so everyone is in one group and pool place = rr_rank (unchanged).
    rr as (
      select g.*,
             row_number() over (partition by g.pool_round order by g.rr_rank)::int as pool_place
        from (select r0.*,
                     (select min(pr.round_number) from public.tournament_matches pm0
                        join public.tournament_rounds pr on pr.id = pm0.round_id and pr.round_type = 'pool'
                       where pm0.tournament_id = p_tournament_id
                         and r0.lo in (pm0.team1_player1, pm0.team1_player2, pm0.team2_player1, pm0.team2_player2)) as pool_round
                from rr0 r0) g
    ),
    pm as (
      -- Playoff matches with both sides set.
      select m.*, r.round_type, r.round_number,
             least(m.team1_player1, coalesce(m.team1_player2, m.team1_player1))    as a_lo,
             greatest(m.team1_player1, coalesce(m.team1_player2, m.team1_player1)) as a_hi,
             least(m.team2_player1, coalesce(m.team2_player2, m.team2_player1))    as b_lo,
             greatest(m.team2_player1, coalesce(m.team2_player2, m.team2_player1)) as b_hi
        from tournament_matches m
        join tournament_rounds r on r.id = m.round_id
       where m.tournament_id = p_tournament_id
         and r.round_type not in ('winners', 'pool')
         and m.team1_player1 is not null and m.team2_player1 is not null
    ),
    fin as (
      select * from pm
       where round_type in ('finals', 'grand_final') and status = 'completed' and winner_team in ('team1', 'team2')
       order by round_number desc, match_order desc limit 1
    ),
    third as (
      select * from pm
       where round_type = 'third_place_match' and status = 'completed' and winner_team in ('team1', 'team2')
       order by round_number desc, match_order desc limit 1
    ),
    pinned as (
      select case when winner_team = 'team1' then a_lo else b_lo end as lo,
             case when winner_team = 'team1' then a_hi else b_hi end as hi, 1 as tier from fin
      union all
      select case when winner_team = 'team1' then b_lo else a_lo end,
             case when winner_team = 'team1' then b_hi else a_hi end, 2 from fin
      union all
      select case when winner_team = 'team1' then a_lo else b_lo end,
             case when winner_team = 'team1' then a_hi else b_hi end, 3 from third
      union all
      select case when winner_team = 'team1' then b_lo else a_lo end,
             case when winner_team = 'team1' then b_hi else a_hi end, 4 from third
    ),
    reached as (
      -- Deepest playoff round each team played in.
      select lo, hi, max(round_number) as deepest from (
        select a_lo as lo, a_hi as hi, round_number from pm
        union all
        select b_lo, b_hi, round_number from pm
      ) x group by lo, hi
    ),
    teams as (
      select lo, hi from rr
      union
      select lo, hi from reached
    ),
    totals as (
      -- W-L over every completed match, playoff included (the stored meaning).
      select t.lo, t.hi,
             coalesce(sum(case when (least(m.team1_player1, coalesce(m.team1_player2, m.team1_player1)), greatest(m.team1_player1, coalesce(m.team1_player2, m.team1_player1))) = (t.lo, t.hi) and m.winner_team = 'team1' then 1
                               when (least(m.team2_player1, coalesce(m.team2_player2, m.team2_player1)), greatest(m.team2_player1, coalesce(m.team2_player2, m.team2_player1))) = (t.lo, t.hi) and m.winner_team = 'team2' then 1
                               else 0 end), 0)::int as wins,
             coalesce(sum(case when (least(m.team1_player1, coalesce(m.team1_player2, m.team1_player1)), greatest(m.team1_player1, coalesce(m.team1_player2, m.team1_player1))) = (t.lo, t.hi) and m.winner_team = 'team2' then 1
                               when (least(m.team2_player1, coalesce(m.team2_player2, m.team2_player1)), greatest(m.team2_player1, coalesce(m.team2_player2, m.team2_player1))) = (t.lo, t.hi) and m.winner_team = 'team1' then 1
                               else 0 end), 0)::int as losses
        from teams t
        left join tournament_matches m
          on m.tournament_id = p_tournament_id and m.status = 'completed' and m.winner_team in ('team1', 'team2')
         and m.team1_player1 is not null and m.team2_player1 is not null
         and t.lo in (m.team1_player1, m.team1_player2, m.team2_player1, m.team2_player2)
       group by t.lo, t.hi
    ),
    ranked_pre as (
      select t.lo, t.hi, tt.wins, tt.losses,
             coalesce((select min(p.tier) from pinned p where p.lo = t.lo and p.hi = t.hi),
                      case when rc.lo is not null then 5 else 6 end) as tier,
             coalesce(rc.deepest, 0) as deepest,
             row_number() over (
               order by coalesce((select min(p.tier) from pinned p where p.lo = t.lo and p.hi = t.hi),
                                 case when rc.lo is not null then 5 else 6 end),
                        coalesce(rc.deepest, 0) desc,
                        -- pool place only once a playoff exists; a pool stage alone keeps its old order.
                        case when exists (select 1 from pm) then coalesce(r.pool_place, 2147483647) else 0 end,
                        coalesce(r.rr_rank, 2147483647),
                        t.lo, t.hi
             ) as rn
        from teams t
        join totals tt on tt.lo = t.lo and tt.hi = t.hi
        left join rr r on r.lo = t.lo and r.hi = t.hi
        left join reached rc on rc.lo = t.lo and rc.hi = t.hi
    ),
    -- Brian 2026-11-25 ("shared 3rd"): playoff teams out in the same round, with no placement match between them,
    -- share the place (no 3rd-place match: both semifinal losers are 3rd; quarterfinal losers 5th). 1, 2, 3, 3, 5.
    ranked_teams as (
      select lo, hi, wins, losses,
             case when tier = 5 then min(rn) over (partition by tier, deepest) else rn end as team_rank
        from ranked_pre
    ),
    team_users as (
      select team_rank, wins, losses, lo as user_id from ranked_teams
      union
      select team_rank, wins, losses, hi from ranked_teams
    ),
    leftovers as (
      select tr.user_id, coalesce(tr.seed, 999) as seed
        from tournament_registrations tr
       where tr.tournament_id = p_tournament_id and tr.status = 'approved'
         and not exists (select 1 from team_users tu where tu.user_id = tr.user_id)
    ),
    leftover_ranked as (
      select user_id,
             (select count(*) from ranked_teams)
               + row_number() over (order by seed asc, user_id asc) as team_rank
        from leftovers
    )
    insert into tournament_final_ranks (tournament_id, user_id, final_rank, wins, losses)
    select p_tournament_id, user_id, team_rank, wins, losses from team_users
    union all
    select p_tournament_id, user_id, team_rank, 0, 0 from leftover_ranked;

    get diagnostics v_rows = row_count;
    return v_rows;
  end if;

  -- Bracket formats: unchanged from migration_fix_champion_rank_collision.sql.
  if v_format in ('single_elimination', 'double_elimination') then
    with raw as (
      select least(team1_player1, coalesce(team1_player2, team1_player1))    as lo,
             greatest(team1_player1, coalesce(team1_player2, team1_player1)) as hi,
             coalesce(team1_score, 0) as pf, coalesce(team2_score, 0) as pa,
             case when winner_team = 'team1' then 1 else 0 end as wins,
             case when winner_team = 'team2' then 1 else 0 end as losses
        from tournament_matches
       where tournament_id = p_tournament_id and status = 'completed'
         and winner_team in ('team1','team2') and team1_player1 is not null
      union all
      select least(team2_player1, coalesce(team2_player2, team2_player1)),
             greatest(team2_player1, coalesce(team2_player2, team2_player1)),
             coalesce(team2_score, 0), coalesce(team1_score, 0),
             case when winner_team = 'team2' then 1 else 0 end,
             case when winner_team = 'team1' then 1 else 0 end
        from tournament_matches
       where tournament_id = p_tournament_id and status = 'completed'
         and winner_team in ('team1','team2') and team2_player1 is not null
    ),
    agg as (
      select lo, hi, sum(wins)::int as wins, sum(losses)::int as losses,
             sum(pf)::int - sum(pa)::int as point_diff
        from raw group by lo, hi
    ),
    gf as (
      select tm.team1_player1, tm.team1_player2, tm.team2_player1, tm.team2_player2, tm.winner_team
        from tournament_matches tm
        join tournament_rounds tr on tr.id = tm.round_id
       where tm.tournament_id = p_tournament_id
         and tr.round_type in ('finals', 'grand_final')
         and tm.status = 'completed' and tm.winner_team in ('team1','team2')
       order by tr.round_number desc, tm.match_order desc
       limit 1
    ),
    gf_loser as (
      select least(case when winner_team = 'team1' then team2_player1 else team1_player1 end,
                   coalesce(case when winner_team = 'team1' then team2_player2 else team1_player2 end,
                            case when winner_team = 'team1' then team2_player1 else team1_player1 end)) as lo,
             greatest(case when winner_team = 'team1' then team2_player1 else team1_player1 end,
                      coalesce(case when winner_team = 'team1' then team2_player2 else team1_player2 end,
                               case when winner_team = 'team1' then team2_player1 else team1_player1 end)) as hi
        from gf
    ),
    gf_winner as (
      select least(case when winner_team = 'team1' then team1_player1 else team2_player1 end,
                   coalesce(case when winner_team = 'team1' then team1_player2 else team2_player2 end,
                            case when winner_team = 'team1' then team1_player1 else team2_player1 end)) as lo,
             greatest(case when winner_team = 'team1' then team1_player1 else team2_player1 end,
                      coalesce(case when winner_team = 'team1' then team1_player2 else team2_player2 end,
                               case when winner_team = 'team1' then team1_player1 else team2_player1 end)) as hi
        from gf
    ),
    with_seed as (
      select a.*, coalesce((
               select min(tr.seed) from tournament_registrations tr
                where tr.tournament_id = p_tournament_id and tr.user_id in (a.lo, a.hi)
             ), 999) as seed,
             (exists (
               select 1 from tournament_champion_badges cb
                where cb.tournament_id = p_tournament_id and cb.user_id in (a.lo, a.hi)
             ) or exists (
               select 1 from gf_winner g where g.lo = a.lo and g.hi = a.hi
             )) as is_champ,
             exists (
               select 1 from gf_loser g where g.lo = a.lo and g.hi = a.hi
             ) as is_gf_loser
        from agg a
    ),
    pre as (
      select *, row_number() over (order by wins desc, point_diff desc, seed asc) as rn
        from with_seed
    ),
    ranked_teams as (
      -- PKL-052: wins, fewer losses, point diff, then the admin's tie order
      -- (seed only keeps an unset tie deterministic). No head-to-head.
      select *, row_number() over (
               order by is_champ desc, is_gf_loser desc, wins desc, losses asc, point_diff desc,
                        coalesce(public._pl_tie_rank(p_tournament_id, lo, hi), 2147483647), seed asc, lo, hi
             ) as team_rank
        from pre
    ),
    team_users as (
      select team_rank, wins, losses, lo as user_id from ranked_teams
      union all
      select team_rank, wins, losses, hi from ranked_teams where hi <> lo
    ),
    leftovers as (
      select tr.user_id,
             coalesce(tr.seed, 999) as seed
        from tournament_registrations tr
       where tr.tournament_id = p_tournament_id and tr.status = 'approved'
         and not exists (select 1 from team_users tu where tu.user_id = tr.user_id)
    ),
    leftover_ranked as (
      select user_id,
             (select coalesce(max(team_rank), 0) from ranked_teams)
               + row_number() over (order by seed asc) as team_rank
        from leftovers
    )
    insert into tournament_final_ranks (tournament_id, user_id, final_rank, wins, losses)
    select p_tournament_id, user_id, team_rank, wins, losses from team_users
    union all
    select p_tournament_id, user_id, team_rank, 0, 0 from leftover_ranked;

    get diagnostics v_rows = row_count;
    return v_rows;
  end if;

  -- PKL-078 (Brian, 2026-11-23: "Whole team shares the place"): MLP places are by team, and every player on a team
  -- takes the team's place, the way doubles partners share one. Final winner 1, Final loser 2, Third Place winner 3,
  -- loser 4, then the other playoff teams (deeper round first), then the rest; inside each tier the team standings
  -- (PKL-077: sub-match W, fewer L, point diff, admin tie order, seed).
  if v_format in ('mlp', 'mlp_random') then
    with st as (
      -- Bug hunt 11-29 #2: once a playoff exists, pool place first (by pool_letter; one group when there are no
      -- pools), then the record. Without a playoff the order is unchanged.
      select x.team_id, x.w, x.l,
             row_number() over (order by x.po_place, x.w desc, x.l asc, x.point_diff desc, x.sub_matches_won desc, x.sub_matches_lost asc, coalesce(x.tie_rank, 2147483647), x.seed, x.team_id) as rr
        from (select s.team_id, s.matchups_won as w, s.matchups_lost as l, s.point_diff, s.sub_matches_won, s.sub_matches_lost, s.tie_rank, s.seed,
                     case when exists (select 1 from tournament_rounds pr
                                        where pr.tournament_id = p_tournament_id
                                          and pr.round_type in ('quarterfinals', 'semifinals', 'third_place_match', 'finals'))
                          then row_number() over (partition by s.pool_letter
                                        order by s.matchups_won desc, s.matchups_lost asc, s.point_diff desc, s.sub_matches_won desc, s.sub_matches_lost asc, coalesce(s.tie_rank, 2147483647), s.seed, s.team_id)
                          else 0 end as po_place
                from public.mlp_team_standings(p_tournament_id) s) x
    ),
    po as (
      select r.id, r.round_type,
             case r.round_type when 'quarterfinals' then 1 when 'semifinals' then 2 when 'third_place_match' then 3 when 'finals' then 4 else 0 end as depth,
             public._mlp_round_winner(r.id) as winner
        from tournament_rounds r
       where r.tournament_id = p_tournament_id
         and r.round_type in ('quarterfinals', 'semifinals', 'third_place_match', 'finals')
    ),
    po_teams as (
      select distinct po.id, po.round_type, po.depth, po.winner, t.id as team_id
        from po
        join tournament_matches m on m.round_id = po.id
        join mlp_teams t on t.tournament_id = p_tournament_id
         and (m.team1_player1 in (t.male_1_id, t.male_2_id, t.female_1_id, t.female_2_id)
           or m.team2_player1 in (t.male_1_id, t.male_2_id, t.female_1_id, t.female_2_id))
    ),
    tiers as (
      select st.team_id, st.w, st.l, st.rr,
             coalesce((select min(case
                        when pt.round_type = 'finals' and pt.winner = st.team_id then 1
                        when pt.round_type = 'finals' and pt.winner is not null then 2
                        when pt.round_type = 'third_place_match' and pt.winner = st.team_id then 3
                        when pt.round_type = 'third_place_match' and pt.winner is not null then 4
                        else 5 end)
                         from po_teams pt where pt.team_id = st.team_id), 6) as tier,
             coalesce((select max(pt.depth) from po_teams pt where pt.team_id = st.team_id), 0) as depth
        from st
    ),
    ranked as (
      -- Brian 2026-11-25 ("shared 3rd"): teams out in the same playoff round, no placement match between them, share it.
      select team_id, w, l, case when tier = 5 then min(rn) over (partition by tier, depth) else rn end as team_rank
        from (select team_id, w, l, tier, depth, row_number() over (order by tier, depth desc, rr) as rn from tiers) x
    ),
    members as (
      select r.team_rank, r.w, r.l, u.user_id
        from ranked r
        join mlp_teams t on t.id = r.team_id
        cross join lateral (values (t.male_1_id), (t.male_2_id), (t.female_1_id), (t.female_2_id)) u(user_id)
       where u.user_id is not null
    ),
    leftovers as (
      select tr.user_id, row_number() over (order by coalesce(tr.seed, 999), tr.user_id) as k
        from tournament_registrations tr
       where tr.tournament_id = p_tournament_id and tr.status = 'approved'
         and not exists (select 1 from members m where m.user_id = tr.user_id)
    )
    insert into tournament_final_ranks (tournament_id, user_id, final_rank, wins, losses)
    select p_tournament_id, user_id, team_rank, w, l from members
    union all
    select p_tournament_id, user_id, (select count(*) from ranked) + k, 0, 0 from leftovers;

    get diagnostics v_rows = row_count;
    return v_rows;
  end if;

  -- Per-player formats (rotating_partners, mlp, ...): wins, fewer losses, point
  -- diff, then the admin's tie order (PKL-052).
  with entrants as (
    select tr.user_id
      from tournament_registrations tr
     where tr.tournament_id = p_tournament_id
       and tr.status = 'approved'
  ),
  match_outcomes as (
    select tm.* from tournament_matches tm
     where tm.tournament_id = p_tournament_id
       and coalesce(tm.status, 'completed') = 'completed'
       and tm.winner_team in ('team1','team2')
  ),
  per_user as (
    select
      e.user_id,
      coalesce(sum(case
        when mo.id is null then 0
        when mo.game_scores is not null and jsonb_typeof(mo.game_scores) = 'array' and jsonb_array_length(mo.game_scores) > 0 then (
          select count(*)::int from jsonb_array_elements(mo.game_scores) g
           where (
             ((mo.team1_player1 = e.user_id or mo.team1_player2 = e.user_id) and (g->>'t1')::int > (g->>'t2')::int)
          or ((mo.team2_player1 = e.user_id or mo.team2_player2 = e.user_id) and (g->>'t2')::int > (g->>'t1')::int)
           ))
        when (mo.team1_player1 = e.user_id or mo.team1_player2 = e.user_id) and mo.winner_team='team1' then 1
        when (mo.team2_player1 = e.user_id or mo.team2_player2 = e.user_id) and mo.winner_team='team2' then 1
        else 0
      end), 0) as wins,
      coalesce(sum(case
        when mo.id is null then 0
        when mo.game_scores is not null and jsonb_typeof(mo.game_scores) = 'array' and jsonb_array_length(mo.game_scores) > 0 then (
          select count(*)::int from jsonb_array_elements(mo.game_scores) g
           where (
             ((mo.team1_player1 = e.user_id or mo.team1_player2 = e.user_id) and (g->>'t2')::int > (g->>'t1')::int)
          or ((mo.team2_player1 = e.user_id or mo.team2_player2 = e.user_id) and (g->>'t1')::int > (g->>'t2')::int)
           ))
        when (mo.team1_player1 = e.user_id or mo.team1_player2 = e.user_id) and mo.winner_team='team2' then 1
        when (mo.team2_player1 = e.user_id or mo.team2_player2 = e.user_id) and mo.winner_team='team1' then 1
        else 0
      end), 0) as losses
    from entrants e
    left join match_outcomes mo
      on e.user_id in (mo.team1_player1, mo.team1_player2, mo.team2_player1, mo.team2_player2)
    group by e.user_id
  ),
  point_diff as (
    -- Points for minus against over the player's completed matches, as the
    -- client's computePlayerStandings (pf - pa).
    select e.user_id,
           coalesce(sum(case
             when mo.id is null then 0
             when e.user_id in (mo.team1_player1, mo.team1_player2) then coalesce(mo.team1_score, 0) - coalesce(mo.team2_score, 0)
             else coalesce(mo.team2_score, 0) - coalesce(mo.team1_score, 0)
           end), 0) as diff
      from entrants e
      left join match_outcomes mo
        on e.user_id in (mo.team1_player1, mo.team1_player2, mo.team2_player1, mo.team2_player2)
     group by e.user_id
  ),
  ranked as (
    -- PKL-052, every per-player format: wins, fewer losses, point diff, then
    -- the admin's tie order (seed only keeps an unset tie deterministic). No
    -- head-to-head, no rating.
    select pu.user_id, pu.wins, pu.losses,
      row_number() over (order by pu.wins desc, pu.losses asc, coalesce(d.diff, 0) desc,
                                  coalesce(public._pl_tie_rank(p_tournament_id, pu.user_id, pu.user_id), 2147483647),
                                  coalesce(tr.seed, 999) asc, pu.user_id) as rk
    from per_user pu
    left join point_diff d on d.user_id = pu.user_id
    left join tournament_registrations tr on tr.tournament_id = p_tournament_id and tr.user_id = pu.user_id
  ),
  champion_row as (
    -- MLP only. rotating_partners has no playoff, so its places are the
    -- standings order exactly (wins, fewer losses, point diff, then the
    -- admin's tie order), as the client's
    -- computePlayerStandings shows them; a champion badge (written by a payout
    -- AFTER ranks exist) must not reorder them on a later recompute.
    select user_id from tournament_champion_badges
     where tournament_id = p_tournament_id
       and v_format in ('mlp', 'mlp_random')
     limit 1
  ),
  with_champion as (
    select r.user_id, r.wins, r.losses,
           row_number() over (
             order by case when r.user_id = (select user_id from champion_row) then 0 else 1 end,
                      r.rk
           ) as rk
    from ranked r
  )
  insert into tournament_final_ranks (tournament_id, user_id, final_rank, wins, losses)
  select p_tournament_id, user_id, rk, wins, losses
    from with_champion;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$function$;
