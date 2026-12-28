-- CAV-Scacchi · 0006 · Ogni minuto chiude le partite scadute (serve l'estensione pg_cron, inclusa in Supabase).
-- Senza pg_cron tutto funziona lo stesso: le scadenze si controllano anche quando un giocatore apre l'app.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('cav-scacchi-sweep', '* * * * *', 'select chess.sweep()');
  end if;
end $$;
