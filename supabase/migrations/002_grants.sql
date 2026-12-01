-- ROVIXANE FORGE — migration 002: table privileges for the Edge Function.
--
-- The 001 migration enabled RLS on both tables but granted no table-level
-- privileges. service_role bypasses RLS, yet PostgREST still requires a
-- GRANT before it will serve a table — so every DB call failed with 403
-- until these grants were added. anon intentionally gets nothing: only
-- the service role (used by the Edge Function) may touch these tables.
grant select, insert, update, delete on public.forge_builds to service_role;
grant select, insert, update, delete on public.forge_rate_limits to service_role;
