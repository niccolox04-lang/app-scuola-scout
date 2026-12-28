-- =============================================================
-- CAV-FC · Migrazione 0014 · Autorizzazione alla pubblicazione (D-025)
-- Stato: APPLICATA al progetto Supabase cav-fc (nome remoto: cavfc_0014_publication_gate).
-- La pubblicazione richiede un'autorizzazione esplicita dell'admin (con MFA),
-- registrata dopo verifica con la scuola. Non si deduce dall'età, che non viene raccolta.
-- =============================================================
alter table football.players
  add column if not exists publication_allowed boolean not null default false;

create or replace function football.admin_set_publication_allowed(
  p_player uuid, p_allowed boolean, p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'Indica la motivazione (es. verifica con la scuola)' using errcode = '22023';
  end if;
  if not exists (select 1 from football.players where id = p_player) then
    raise exception 'Giocatore inesistente' using errcode = 'P0002';
  end if;

  update football.players set publication_allowed = p_allowed where id = p_player;

  -- Revocare l'autorizzazione nasconde subito il profilo
  if not p_allowed then
    update football.player_profiles
       set is_published = false, published_at = null, updated_at = now()
     where player_id = p_player and is_published;
  end if;

  perform security.log_event('player.publication_allowed', 'player', p_player::text,
    jsonb_build_object('allowed', p_allowed, 'note', trim(p_note)));
end;
$$;

create or replace function football.set_my_publication(
  p_publish boolean, p_confirmed boolean, p_document_version text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pid uuid := football.my_player_id();
begin
  if v_pid is null then
    raise exception 'Nessun profilo giocatore collegato' using errcode = '42501';
  end if;
  if p_document_version is null
     or p_document_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-v[0-9]{1,3})?$' then
    raise exception 'Versione del documento non valida' using errcode = '22023';
  end if;
  if p_publish then
    if not coalesce(p_confirmed, false) then
      raise exception 'Conferma la pubblicazione per continuare' using errcode = '22023';
    end if;
    if not exists (select 1 from football.players where id = v_pid and publication_allowed) then
      raise exception 'La pubblicazione non è ancora autorizzata dalla squadra' using errcode = '42501';
    end if;
    if not exists (
      select 1 from football.player_profiles pp
      where pp.player_id = v_pid and pp.sports_name is not null
    ) then
      raise exception 'Inserisci il nome sportivo prima di pubblicare' using errcode = '22023';
    end if;
  end if;

  update football.player_profiles
     set is_published = p_publish,
         published_at = case when p_publish then now() else null end,
         updated_at = now()
   where player_id = v_pid;

  insert into football.consent_log (user_id, kind, action, document_version)
  values (v_uid, 'publication', case when p_publish then 'grant' else 'revoke' end, p_document_version);

  perform security.log_event('player.publication', 'player', v_pid::text,
    jsonb_build_object('published', p_publish));
end;
$$;

create or replace function football.public_roster()
returns table (
  player_id uuid, display_name text, shirt_number smallint, role text, bio text,
  photo_path text, secondary_role text, height_cm smallint, preferred_foot text, traits text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select p.id,
         coalesce(pp.sports_name, p.display_name),
         p.shirt_number,
         p.role,
         pp.bio,
         case when pp.photo_consent_at is not null then pp.photo_path end,
         pp.secondary_role,
         pp.height_cm,
         pp.preferred_foot,
         pp.traits
  from football.players p
  join football.player_profiles pp on pp.player_id = p.id and pp.is_published
  join core.profiles pr on pr.id = p.user_id and pr.account_status = 'active'
  where p.is_active and p.user_id is not null and p.publication_allowed
  order by p.shirt_number nulls last, coalesce(pp.sports_name, p.display_name);
end;
$$;

create or replace function public.admin_set_publication_allowed(p_player uuid, p_allowed boolean, p_note text)
returns void language sql security invoker set search_path = ''
as $$ select football.admin_set_publication_allowed(p_player, p_allowed, p_note); $$;

revoke all on function football.admin_set_publication_allowed(uuid, boolean, text) from public, anon;
grant execute on function football.admin_set_publication_allowed(uuid, boolean, text) to authenticated;
revoke all on function public.admin_set_publication_allowed(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_publication_allowed(uuid, boolean, text) to authenticated;
