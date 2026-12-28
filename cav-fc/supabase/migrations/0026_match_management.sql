-- =============================================================
-- CAV-FC · Migrazione 0026 · Calendario partite (staff) e storico consensi
-- Prima di questa migrazione nessuno poteva creare una partita dall'app.
-- =============================================================

create or replace function football.create_match(
  p_opponent text, p_cavour_home boolean, p_competition text,
  p_kickoff timestamptz, p_venue text, p_derby boolean
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_opp_name text := btrim(coalesce(p_opponent, ''));
  v_comp text := btrim(coalesce(p_competition, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_cavour uuid;
  v_opp uuid;
  v_id uuid;
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  if char_length(v_opp_name) not between 2 and 80 then
    raise exception 'Il nome dell''avversario deve avere da 2 a 80 caratteri' using errcode = '22023';
  end if;
  if char_length(v_comp) not between 2 and 80 then
    raise exception 'Indica la competizione (2–80 caratteri)' using errcode = '22023';
  end if;
  if v_venue is not null and char_length(v_venue) > 120 then
    raise exception 'Il campo supera 120 caratteri' using errcode = '22023';
  end if;
  if p_kickoff is null or p_kickoff not between now() - interval '1 year' and now() + interval '1 year' then
    raise exception 'Data non valida' using errcode = '22023';
  end if;

  select id into v_cavour from football.teams where is_cavour;
  if v_cavour is null then
    insert into football.teams (name, short_name, is_cavour) values ('Cavour', 'CAV', true) returning id into v_cavour;
  end if;
  select id into v_opp from football.teams where not is_cavour and lower(name) = lower(v_opp_name) limit 1;
  if v_opp is null then
    insert into football.teams (name) values (v_opp_name) returning id into v_opp;
  end if;

  insert into football.matches
    (home_team_id, away_team_id, competition, kickoff_at, predictions_close_at, venue, is_derby, created_by)
  values (
    case when coalesce(p_cavour_home, true) then v_cavour else v_opp end,
    case when coalesce(p_cavour_home, true) then v_opp else v_cavour end,
    v_comp, p_kickoff, p_kickoff, v_venue, coalesce(p_derby, false), (select auth.uid()))
  returning id into v_id;

  perform security.log_event('match.created', 'match', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

-- Orario, competizione e campo: solo prima della partita. Una partita rinviata con nuova data torna in programma.
create or replace function football.reschedule_match(
  p_match uuid, p_kickoff timestamptz, p_competition text, p_venue text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_comp text := nullif(btrim(coalesce(p_competition, '')), '');
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
begin
  if not core.is_staff() then raise exception 'Operazione riservata allo staff' using errcode = '42501'; end if;
  if p_kickoff is null or p_kickoff <= now() or p_kickoff > now() + interval '1 year' then
    raise exception 'La nuova data deve essere nel futuro' using errcode = '22023';
  end if;
  if (v_comp is not null and char_length(v_comp) not between 2 and 80)
     or (v_venue is not null and char_length(v_venue) > 120) then
    raise exception 'Testo non valido' using errcode = '22023';
  end if;
  update football.matches set
    kickoff_at = p_kickoff,
    predictions_close_at = p_kickoff,
    competition = coalesce(v_comp, competition),
    venue = coalesce(v_venue, venue),
    status = case when status = 'postponed' then 'scheduled'::football.match_status else status end,
    updated_at = now()
  where id = p_match and status in ('scheduled','predictions_open','postponed');
  if not found then
    raise exception 'La partita non esiste o è già iniziata' using errcode = 'P0002';
  end if;
  perform security.log_event('match.rescheduled', 'match', p_match::text, '{}'::jsonb);
end;
$$;

-- Storico dei propri consensi (registro in sola aggiunta)
create or replace function core.my_consents()
returns table (kind text, action text, document_version text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.kind, c.action, c.document_version, c.created_at
  from football.consent_log c
  where c.user_id = (select auth.uid())
  order by c.created_at desc, c.id desc
  limit 50;
$$;

create or replace function public.create_match(
  p_opponent text, p_cavour_home boolean, p_competition text, p_kickoff timestamptz, p_venue text, p_derby boolean
) returns uuid language sql set search_path = ''
as $$ select football.create_match(p_opponent, p_cavour_home, p_competition, p_kickoff, p_venue, p_derby); $$;
create or replace function public.reschedule_match(p_match uuid, p_kickoff timestamptz, p_competition text, p_venue text)
returns void language sql set search_path = ''
as $$ select football.reschedule_match(p_match, p_kickoff, p_competition, p_venue); $$;
create or replace function public.my_consents()
returns table (kind text, action text, document_version text, created_at timestamptz)
language sql stable set search_path = '' as $$ select * from core.my_consents(); $$;

grant usage on schema core, football to authenticated;
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace::regnamespace::text in ('core','football','public')
      and p.proname in ('create_match','reschedule_match','my_consents')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
