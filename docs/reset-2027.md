# The January 1, 2027 relaunch

Launch #001 is Friday, January 1, 2027, at midnight Eastern. Launch numbers start over that day, so the rows the earlier run (from October 2026) left in Supabase would mix with the new launches: anyone who played the old #001 could not record a guess for the new one. These two snippets, for the Supabase SQL Editor, check who is in there and then clear it.

Sets 070, 068 and 069 swapped places with 001, 002 and 003, in that order, so the New Year questions play on January 1 to 3, starting with the one about New Year’s Day. Set N plays on January 1 plus N − 1 days, and set 100 on April 10, 2027.

## 1. Check who has played

Changes nothing. One row for each player id, with when it was first and last active and how many rows it has in each table.

```sql
select
  player_id,
  min(active_at) as first_activity,
  max(active_at) as last_activity,
  count(*) filter (where source = 'guesses') as guesses_rows,
  count(*) filter (where source = 'events') as events_rows,
  count(*) filter (where source = 'players') as players_rows
from (
  select player_id, created_at as active_at, 'guesses' as source
  from public.guesses
  union all
  select player_id, created_at, 'events' from public.events
  union all
  select player_id, first_seen, 'players' from public.players
) as activity
group by player_id
order by first_activity;
```

A player id belongs to a browser, not a person: the same phone has a different one in Safari, in an app's built-in browser and in a private tab, so two people can show up as more than two rows. A browser keeps its own id in localStorage under `liftoff.playerId`.

## 2. Clear the earlier run

**Run only after checking the first.** This can't be undone. It empties `guesses`, `events` and `players` together or not at all, and leaves `client_errors` alone.

```sql
-- Run only after checking the first.
begin;
delete from public.guesses;
delete from public.events;
delete from public.players;
commit;
```

Playing on the old version after this adds rows again. If anyone does before the relaunch is deployed, run both snippets again before midnight Eastern on December 31.
