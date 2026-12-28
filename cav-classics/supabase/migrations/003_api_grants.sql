-- GIA' APPLICATA al progetto tramite il connettore Supabase. Serve solo per ricreare il database da zero.
-- Le tabelle create dall'SQL Editor non concedevano privilegi ai ruoli dell'API (403) e davano TRUNCATE ad anon.
revoke all on table public.user_state from anon, authenticated, service_role;
revoke all on table public.ai_usage   from anon, authenticated, service_role;
grant select, insert, update, delete on table public.user_state to authenticated;
grant select on table public.user_state to service_role;
grant select, insert, delete on table public.ai_usage to service_role;
grant usage, select on sequence public.ai_usage_id_seq to service_role;
