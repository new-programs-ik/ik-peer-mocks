-- 0032_lock_down_function_access.sql
--
-- Until now every function in the public schema could be called through the
-- API by anyone, signed in or not: Postgres lets everybody run a new function
-- by default, and no earlier migration took that away. Two internal helpers
-- take a learner id and act on it with no check of who is calling:
--   _scrub_identity  blanks the name and email and unlinks the sign-in
--   _leaver_cleanup  cancels sessions and invitations, closes requests
--
-- After this migration:
--   * signed-out callers can run no function at all;
--   * signed-in members can run only the functions the app itself calls;
--   * the internal helpers run only from inside other functions, from the
--     scheduled job, or with the service role (scripts).
-- SECURITY DEFINER functions run as their owner, so their own calls to the
-- helpers keep working.
--
-- RULE FOR LATER MIGRATIONS: a new function is callable by everyone until its
-- migration says otherwise. Every new function needs
--   revoke execute on function ... from public, anon;
-- and, if the app should not call it directly, also "from authenticated".

do $$
declare
  f record;
  sig text;
  internal constant text[] := array[
    '_scrub_identity', '_leaver_cleanup', '_caller_email', 'is_admin',
    'recompute_reliability', 'recompute_reliability_all',
    'complete_due_sessions', 'run_reliability_maintenance'
  ];
begin
  for f in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  loop
    sig := format('%I.%I(%s)', f.nspname, f.proname, f.args);
    execute format('revoke execute on function %s from public, anon', sig);
    execute format('grant execute on function %s to service_role', sig);
    if f.proname = any (internal) then
      execute format('revoke execute on function %s from authenticated', sig);
    else
      execute format('grant execute on function %s to authenticated', sig);
    end if;
  end loop;
end $$;

-- Security advisor: the one function without a pinned search path.
alter function public._keep_owner_closed() set search_path = public;
