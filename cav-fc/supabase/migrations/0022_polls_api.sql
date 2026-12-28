-- =============================================================
-- CAV-FC · Migrazione 0022 · Sondaggi: elenco, creazione, eliminazione
-- I voti individuali non escono mai: solo conteggi, e solo dopo aver votato,
-- a sondaggio chiuso o allo staff.
-- =============================================================

create or replace function community.list_polls()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.poll order by x.is_open desc, x.closes_at desc), '[]'::jsonb)
  from (
    select
      p.closes_at,
      (now() >= p.opens_at and now() < p.closes_at) as is_open,
      jsonb_build_object(
        'id', p.id,
        'question', p.question,
        'closes_at', p.closes_at,
        'is_open', (now() >= p.opens_at and now() < p.closes_at),
        'my_option', mine.option_id,
        'results_visible', r.visible,
        'options', (
          select jsonb_agg(jsonb_build_object(
                   'id', o.id,
                   'label', o.label,
                   'votes', case when r.visible then
                     (select count(*) from community.poll_votes v where v.option_id = o.id) end
                 ) order by o.position)
          from community.poll_options o where o.poll_id = p.id
        )
      ) as poll
    from community.polls p
    left join community.poll_votes mine
      on mine.poll_id = p.id and mine.user_id = (select auth.uid())
    cross join lateral (
      select (mine.option_id is not null or now() >= p.closes_at or (select core.is_staff())) as visible
    ) r
    where (select auth.uid()) is not null and p.opens_at <= now()
    order by p.closes_at desc
    limit 30
  ) x;
$$;

create or replace function community.create_poll(p_question text, p_options text[], p_closes_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_question text := btrim(coalesce(p_question, ''));
  v_options text[];
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;

  select array_agg(btrim(o) order by ord) into v_options
  from unnest(p_options) with ordinality as t(o, ord)
  where btrim(coalesce(o, '')) <> '';

  if char_length(v_question) not between 5 and 200 then
    raise exception 'La domanda deve avere tra 5 e 200 caratteri' using errcode = '22023';
  end if;
  if coalesce(array_length(v_options, 1), 0) not between 2 and 8 then
    raise exception 'Servono da 2 a 8 opzioni' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_options) o where char_length(o) > 80) then
    raise exception 'Ogni opzione può avere al massimo 80 caratteri' using errcode = '22023';
  end if;
  if (select count(distinct lower(o)) from unnest(v_options) o) <> array_length(v_options, 1) then
    raise exception 'Le opzioni devono essere diverse tra loro' using errcode = '22023';
  end if;
  if p_closes_at is null or p_closes_at <= now() then
    raise exception 'La chiusura deve essere nel futuro' using errcode = '22023';
  end if;

  insert into community.polls (question, closes_at, created_by)
  values (v_question, p_closes_at, (select auth.uid()))
  returning id into v_id;

  insert into community.poll_options (poll_id, label, position)
  select v_id, o, ord::smallint from unnest(v_options) with ordinality as t(o, ord);

  perform security.log_event('poll.create', 'poll', v_id::text, jsonb_build_object('question', v_question));
  return v_id;
end;
$$;

create or replace function community.delete_poll(p_poll uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_question text;
begin
  if not core.is_staff() then
    raise exception 'Operazione riservata allo staff' using errcode = '42501';
  end if;
  delete from community.polls where id = p_poll returning question into v_question;
  if not found then
    raise exception 'Sondaggio non trovato' using errcode = 'P0002';
  end if;
  perform security.log_event('poll.delete', 'poll', p_poll::text, jsonb_build_object('question', v_question));
end;
$$;

create or replace function public.list_polls()
returns jsonb language sql stable set search_path = ''
as $$ select community.list_polls(); $$;

create or replace function public.create_poll(p_question text, p_options text[], p_closes_at timestamptz)
returns uuid language sql set search_path = ''
as $$ select community.create_poll(p_question, p_options, p_closes_at); $$;

create or replace function public.delete_poll(p_poll uuid)
returns void language sql set search_path = ''
as $$ select community.delete_poll(p_poll); $$;

grant usage on schema community to authenticated;

revoke all on function community.list_polls() from public, anon;
revoke all on function community.create_poll(text, text[], timestamptz) from public, anon;
revoke all on function community.delete_poll(uuid) from public, anon;
revoke all on function public.list_polls() from public, anon;
revoke all on function public.create_poll(text, text[], timestamptz) from public, anon;
revoke all on function public.delete_poll(uuid) from public, anon;
grant execute on function community.list_polls() to authenticated;
grant execute on function community.create_poll(text, text[], timestamptz) to authenticated;
grant execute on function community.delete_poll(uuid) to authenticated;
grant execute on function public.list_polls() to authenticated;
grant execute on function public.create_poll(text, text[], timestamptz) to authenticated;
grant execute on function public.delete_poll(uuid) to authenticated;
