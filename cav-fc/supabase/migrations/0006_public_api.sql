-- =============================================================
-- CAV-FC · Migrazione 0006 · Superficie API pubblica
-- Stato: SCRITTA, NON ESEGUITA.
-- Solo il schema public è esposto da PostgREST. Gli schemi core, game,
-- community e security NON vanno aggiunti agli schemi esposti nel dashboard.
-- Le funzioni public sono wrapper sottili: la logica resta negli schemi interni.
-- =============================================================

create or replace function public.set_my_class(p_year smallint, p_section char)
returns core.profiles
language sql
security invoker
set search_path = ''
as $$
  select core.set_my_class(p_year, p_section);
$$;

create or replace function public.submit_prediction(p_question uuid, p_option text)
returns game.predictions
language sql
security invoker
set search_path = ''
as $$
  select game.submit_prediction(p_question, p_option);
$$;

create or replace function public.settle_question(p_question uuid, p_correct text)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select game.settle_question(p_question, p_correct);
$$;

create or replace function public.my_points()
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select game.my_points();
$$;

create or replace function public.leaderboard(p_limit integer default 50)
returns table (
  pos bigint, nickname text, class_year smallint, class_section char, points bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from game.leaderboard(p_limit);
$$;

create or replace function public.cast_poll_vote(p_poll uuid, p_option uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select community.cast_poll_vote(p_poll, p_option);
$$;

create or replace function public.cast_mvp_vote(p_match uuid, p_player uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select community.cast_mvp_vote(p_match, p_player);
$$;

-- Wrapper: solo utenti autenticati, eccetto la classifica pubblica
revoke all on function public.set_my_class(smallint, char) from public, anon;
grant execute on function public.set_my_class(smallint, char) to authenticated;
revoke all on function public.submit_prediction(uuid, text) from public, anon;
grant execute on function public.submit_prediction(uuid, text) to authenticated;
revoke all on function public.settle_question(uuid, text) from public, anon;
grant execute on function public.settle_question(uuid, text) to authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;
revoke all on function public.leaderboard(integer) from public;
grant execute on function public.leaderboard(integer) to anon, authenticated;
revoke all on function public.cast_poll_vote(uuid, uuid) from public, anon;
grant execute on function public.cast_poll_vote(uuid, uuid) to authenticated;
revoke all on function public.cast_mvp_vote(uuid, uuid) from public, anon;
grant execute on function public.cast_mvp_vote(uuid, uuid) to authenticated;
