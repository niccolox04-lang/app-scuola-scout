-- =============================================================
-- CAV-FC · Migrazione 0030 · Spazio personale: statistiche, riconoscimenti, calendario
-- Tutto è calcolato da dati già registrati: nulla di nuovo viene raccolto.
-- =============================================================

create or replace function football.my_stats()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'attendance', (select count(*) from football.match_attendance a where a.user_id = v_uid and a.voided_at is null),
    'predictions', (select count(*) from game.predictions p where p.user_id = v_uid),
    'predictions_settled', (select count(*) from game.predictions p
        join game.prediction_questions q on q.id = p.question_id and q.status = 'settled' where p.user_id = v_uid),
    'predictions_correct', (select count(*) from game.predictions p
        join game.prediction_questions q on q.id = p.question_id and q.status = 'settled' and q.correct_option = p.option
        where p.user_id = v_uid),
    'mvp_votes', (select count(*) from community.mvp_votes v where v.user_id = v_uid),
    'points', (select coalesce(sum(t.amount), 0) from game.point_transactions t where t.user_id = v_uid),
    'history', (select coalesce(jsonb_agg(h order by h ->> 'at' desc), '[]'::jsonb) from (
        select jsonb_build_object('at', t.created_at, 'amount', t.amount, 'reason', t.reason) as h
        from game.point_transactions t where t.user_id = v_uid order by t.created_at desc limit 30) x),
    'mvp_awards', (select coalesce(jsonb_agg(jsonb_build_object(
        'match_id', m.id, 'label', community.match_label(m.id), 'player', football.public_label(w.player_id), 'votes', w.n
      ) order by m.kickoff_at desc), '[]'::jsonb)
      from (select * from football.matches f where f.status = 'finished' and now() > f.kickoff_at + interval '7 days'
            order by f.kickoff_at desc limit 20) m
      join lateral (select v.player_id, count(*) as n from community.mvp_votes v where v.match_id = m.id
                    group by v.player_id order by count(*) desc, v.player_id limit 1) w on true)
  );
end;
$$;

-- Impegni personali: partite, convocazioni, scadenze di pronostici, voto MVP e mercato.
create or replace function football.my_agenda()
returns table (kind text, at timestamptz, title text, detail text, source_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from core.profiles where id = v_uid and account_status = 'active') then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  return query
  select * from (
    select case when c.status is null then 'match' else 'callup' end, m.kickoff_at,
      community.match_label(m.id),
      case c.status::text when 'called' then 'Sei convocato: rispondi' when 'confirmed' then 'Convocazione confermata'
        when 'declined' then 'Hai risposto che non puoi' else coalesce(m.venue, m.competition) end,
      m.id
    from football.matches m
    left join (football.callups c join football.players p on p.id = c.player_id and p.user_id = v_uid) on c.match_id = m.id
    where m.status in ('scheduled','predictions_open','live','half_time') and m.kickoff_at > now() - interval '3 hours'
    union all
    select 'prediction', q.closes_at, q.prompt, 'Scadenza pronostico', q.match_id
    from game.prediction_questions q
    where q.status = 'open' and q.closes_at > now()
      and not exists (select 1 from game.predictions p where p.question_id = q.id and p.user_id = v_uid)
    union all
    select 'mvp', m.kickoff_at + interval '7 days', community.match_label(m.id), 'Ultimo giorno per votare il migliore', m.id
    from football.matches m
    where m.status = 'finished' and now() < m.kickoff_at + interval '7 days'
      and exists (select 1 from football.lineups l where l.match_id = m.id)
      and not exists (select 1 from community.mvp_votes v where v.match_id = m.id and v.user_id = v_uid)
    union all
    select 'market', case when w.opens_at > now() then w.opens_at else w.closes_at end,
      'Mercato Fantacalcio', case when w.opens_at > now() then 'Apertura' else 'Chiusura' end, w.id
    from fantasy.windows w join fantasy.seasons s on s.id = w.season_id and s.is_active
    where w.closes_at > now()
  ) a
  order by 2
  limit 60;
end;
$$;

create or replace function community.on_match_finished()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in
    select p.user_id from football.callups c join football.players p on p.id = c.player_id
      where c.match_id = new.id and p.user_id is not null
    union
    select a.user_id from football.match_attendance a where a.match_id = new.id and a.voided_at is null
  loop
    perform community.notify(r.user_id, 'match', 'Risultato finale',
      community.match_label(new.id) || ': ' || new.home_score || '-' || new.away_score, new.id);
  end loop;
  return null;
end;
$$;
create trigger matches_result_notify after update of status on football.matches
  for each row when (old.status is distinct from new.status and new.status::text = 'finished')
  execute function community.on_match_finished();

create or replace function public.my_stats() returns jsonb language sql stable set search_path = ''
as $$ select football.my_stats(); $$;
create or replace function public.my_agenda()
returns table (kind text, at timestamptz, title text, detail text, source_id uuid)
language sql stable set search_path = '' as $$ select * from football.my_agenda(); $$;

grant usage on schema football to authenticated;
revoke all on function community.on_match_finished() from public, anon, authenticated;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace::regnamespace::text in ('football','public') and p.proname in ('my_stats','my_agenda')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
