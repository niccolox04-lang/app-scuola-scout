-- CAV-Scacchi · 0005 · Permessi. Da rieseguire dopo ogni nuova funzione in "public".

-- Tabelle: RLS attiva, nessuna policy e nessun permesso diretto
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'chess' loop
    execute format('alter table chess.%I enable row level security', t.tablename);
  end loop;
end $$;
revoke all on all tables in schema chess from public, anon, authenticated;
revoke all on all functions in schema chess from public, anon, authenticated;
alter default privileges in schema chess revoke all on tables from public, anon, authenticated;
alter default privileges in schema chess revoke execute on functions from public;

-- Funzioni dell'app: solo utenti con accesso. commit_move: solo il server.
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in (
    'me','nickname_available','save_profile','game_state','commit_move','game_action','send_reaction','find_opponent','cancel_search',
    'create_challenge','answer_challenge','lobby','game_history','create_tournament','join_tournament','tournament_state',
    'path_state','complete_lesson','record_puzzle','puzzle_stats','save_record','add_reviews','my_reviews','answer_review',
    'save_solo_game','solo_history','solo_game','ai_take','leaderboard','search_players','player_profile','report_player',
    'admin_overview','admin_action','export_my_data','delete_my_account')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to %s', f.sig, case when f.proname = 'commit_move' then 'service_role' else 'authenticated' end);
  end loop;
end $$;

-- Tempo reale: ciascuno può ascoltare solo il proprio canale "user:<id>"
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists cav_own_channel on realtime.messages';
    execute $p$create policy cav_own_channel on realtime.messages for select to authenticated
             using (extension = 'broadcast' and realtime.topic() = 'user:' || (select auth.uid())::text)$p$;
  end if;
end $$;
