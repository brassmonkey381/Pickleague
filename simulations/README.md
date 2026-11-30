# Pickleague simulations

> Bot rehearsals against prod are retired (Brian 2026-11-25, PKL-094). New standings and tournament checks are
> SQL scenarios run in `begin ... rollback`. The pure-function sweeps below still run locally.

A growing collection of scripts that exercise app behavior end-to-end and assert
on the results. Each script is a runnable Node program; failures exit with code 1.

## Setup

```
cd simulations
npm install
```

## Running

```
npm run brackets        # exercise all bracket generators across player counts
```

## What's here

| Script | npm script | What it covers | Touches Supabase? |
|---|---|---|---|
| `brackets.ts` | `brackets` | round-robin, single-elim, pool play, rotating partners, MLP, seeding, pool snake-draft | No |
| `sweep-rotating-partners.ts` | `rotating-partners` | rotating-partner schedules across player counts | No |
| `sweep-doubles.ts` | `sweep-doubles` | doubles schedules across team counts | No |
| `sweep-mlp-schedule.ts` | `sweep-mlp-schedule` | MLP schedules | No |
| `sweep-round-robin.ts`, `sweep-pool-play.ts`, `sweep-elim-gen.ts` | (run with `npx tsx`) | the other generators | No |
| `simulate-flows.ts` | `flows` | end-to-end flows with SIM users | Yes (retired) |
| `db-standings-check.ts`, `live-qa-pkl034.ts`, `replay-tournament.ts`, `qa/pools-oracle.ts` | (run with `npx tsx`) | live standings checks and replays | Yes (retired, PKL-094) |

## Conventions for SIM-against-prod scripts (historical; no new ones)

- Every test user has email `sim_<scenario>_<n>@pickleague.test` and username `sim_*`.
- Every league name starts with `[SIM]`.
- Every tournament name starts with `[SIM]`.
- Every script must run a `cleanup()` step at the start AND end that deletes
  every row matching the SIM pattern in the right FK order. Cleanup must be
  idempotent — runnable when there's nothing to clean.
- Never assume the DB is empty; assertions key on counts of newly created rows,
  not totals.
