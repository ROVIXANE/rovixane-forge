-- ROVIXANE FORGE — Supabase backend state (migration 001)
--
-- Replaces the Node server's in-memory maps (server/index.js) with Postgres
-- rows, because Supabase Edge Functions are stateless: every invocation may
-- run on a fresh isolate. Two tables and one RPC:
--
--   forge_builds       — one row per dispatched build (build_id PK).
--   forge_rate_limits  — fixed hourly window counters per IP.
--   forge_check_rate_limit(ip, limit) — atomic counter bump + verdict.
--
-- Access: RLS is enabled on both tables with NO policies, so the anon and
-- authenticated roles see nothing. The Edge Function connects with the
-- SERVICE_ROLE key, which bypasses RLS. Nothing in this migration grants
-- public access to anything.
--
-- Apply in the Supabase dashboard: SQL Editor → paste → Run. (Or:
-- `supabase db push` after `supabase link`.)
-- Safe to re-run: all statements are IF NOT EXISTS / CREATE OR REPLACE.

create table if not exists public.forge_builds (
  build_id text primary key,
  board_id text not null,
  fqbn text not null,
  -- Canonical state: queued / preparing / resolving_dependencies /
  -- compiling / packaging / success / failed / cancelled.
  status text not null default 'queued',
  stage text not null default 'queued',
  run_id bigint,
  artifact_id bigint,
  html_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.forge_rate_limits (
  ip text not null,
  window_start timestamptz not null,
  count int not null default 1,
  primary key (ip, window_start)
);

-- Index for the concurrent-builds count (status IN active states).
create index if not exists forge_builds_active_idx
  on public.forge_builds (status)
  where status in ('queued', 'preparing', 'resolving_dependencies', 'compiling', 'packaging');

-- Old rate-limit windows accumulate one row per IP per hour; prune anything
-- older than 2 hours. (Run manually or on a schedule; the table is tiny.)
-- delete from public.forge_rate_limits where window_start < now() - interval '2 hours';

alter table public.forge_builds enable row level security;
alter table public.forge_rate_limits enable row level security;
-- Deliberately NO policies: with RLS on and no policy, anon/authenticated
-- get zero rows. The Edge Function uses the service_role key, which
-- bypasses RLS entirely.

-- Atomic fixed-window rate check. The window is the current clock hour
-- (date_trunc('hour', now())); the counter is bumped in the same statement
-- that reads it, so concurrent dispatches cannot over-allow. Returns
-- {"allowed": bool, "retry_after": seconds-until-window-end}.
create or replace function public.forge_check_rate_limit(p_ip text, p_limit int)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_window timestamptz := date_trunc('hour', now());
  v_count int;
  v_retry int;
begin
  insert into public.forge_rate_limits (ip, window_start, count)
  values (p_ip, v_window, 1)
  on conflict (ip, window_start)
  do update set count = public.forge_rate_limits.count + 1
  returning count into v_count;

  if v_count > p_limit then
    v_retry := greatest(1, extract(epoch from (v_window + interval '1 hour' - now()))::int);
    return jsonb_build_object('allowed', false, 'retry_after', v_retry);
  end if;
  return jsonb_build_object('allowed', true, 'retry_after', 0);
end;
$$;

-- Only the service role may call the RPC (the Edge Function's key).
-- PostgREST would otherwise expose it to the anon key as well.
revoke all on function public.forge_check_rate_limit(text, int) from public;
grant execute on function public.forge_check_rate_limit(text, int) to service_role;
