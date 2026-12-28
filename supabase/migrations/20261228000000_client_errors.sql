-- Liftoff: errors players' pages hit.
--
-- The page sends what went wrong, on which address, in which browser and
-- build, at most a few times per page load. There is no player id: a report
-- can't be tied to anyone's guesses. The API cuts every field to size
-- (CLIENT_ERROR_LIMITS in src/api/contract.ts); the checks here hold the same
-- limits. The query that reads this is in docs/analytics.sql.

create table public.client_errors (
  id           bigint generated always as identity primary key,
  message      text not null check (char_length(message) between 1 and 500),
  stack        text not null check (char_length(stack) <= 4000),
  route        text not null check (char_length(route) <= 200),
  user_agent   text not null check (char_length(user_agent) <= 400),
  app_version  text not null check (char_length(app_version) <= 40),
  created_at   timestamptz not null default now()
);

create index client_errors_by_time on public.client_errors (created_at desc);

-- Same access model as the other tables: only the API's role.
alter table public.client_errors enable row level security;
grant select, insert, update, delete on public.client_errors to service_role;
revoke all on public.client_errors from anon, authenticated;
