-- Liftoff: optional hints that cost fuel.
--
-- Each guess now says which hints the player took before firing. A guess
-- sent without any, as every page did before, keeps none, so the API that
-- was live before this migration goes on working after it.
--
-- A hint makes a close guess easier, so the crowd is compared on the guesses
-- made without one: closeShare and percentile count those alone, players
-- still counts everyone, and unhintedPlayers says how many the comparison
-- covers. crowd_stats keeps its signature, so its grants carry over.

alter table public.guesses
  add column hints text[] not null default '{}'
  constraint guesses_hints_known
    check (hints <@ array['term', 'numbers', 'setup']::text[]);

create or replace function public.crowd_stats(
  p_launch     integer,
  p_stage      smallint,
  p_log_error  double precision default null
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'players', count(*),
    'unhintedPlayers', count(*) filter (where g.hints = '{}'),
    'closeShare', round(coalesce(
      avg((g.exact or g.log_error <= ln(1.1))::int) filter (where g.hints = '{}'),
      0), 4),
    'percentile', case
      when p_log_error is null then null
      else round(coalesce(
        avg((g.log_error > p_log_error)::int) filter (where g.hints = '{}'),
        0), 4)
    end
  )
  from public.guesses g
  where g.launch = p_launch and g.stage = p_stage;
$$;
