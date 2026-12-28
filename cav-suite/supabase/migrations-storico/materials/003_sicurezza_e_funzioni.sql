-- =====================================================================
-- 003: ruolo docente, materiali in evidenza, registro azioni (audit),
-- raccolte personali, statistiche admin, hardening dei permessi.
-- =====================================================================

-- 1. Ruoli
alter table public.profiles drop constraint if exists profiles_ruolo_check;
alter table public.profiles add constraint profiles_ruolo_check check (ruolo in ('studente','docente','admin'));

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.ruolo in ('docente','admin'));
$$;

-- 2. Registro azioni (solo lettura per gli admin; scritto dai trigger)
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  azione text not null,
  oggetto text,
  dettagli jsonb
);
alter table public.audit_log enable row level security;
create policy "audit: legge solo admin" on public.audit_log for select to authenticated
  using (public.is_admin());

-- 3. Materiali in evidenza
alter table public.materials add column if not exists in_evidenza boolean not null default false;

-- 4. Visibilità: lo staff vede tutto ciò che non è nascosto
create or replace function public.puo_vedere(m public.materials) returns boolean
language sql stable security definer set search_path = public as $$
  select m.owner_id = auth.uid()
      or public.is_admin()
      or (not m.nascosto and (
           m.visibilita = 'istituto'
           or public.is_staff()
           or m.sezione = (select p.sezione from public.profiles p where p.id = auth.uid())));
$$;

-- 5. Regole di modifica (trigger)
create or replace function public.gestisci_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare contenuto_uguale boolean;
begin
  -- Se cambiano solo i contatori (es. download), è sempre consentito
  contenuto_uguale := (new.titolo, new.descrizione, new.materia, new.tag, new.visibilita, new.sezione,
                       new.file_path, new.file_nome, new.mime, new.dimensione, new.nascosto,
                       new.in_evidenza, new.owner_id)
                   is not distinct from
                      (old.titolo, old.descrizione, old.materia, old.tag, old.visibilita, old.sezione,
                       old.file_path, old.file_nome, old.mime, old.dimensione, old.nascosto,
                       old.in_evidenza, old.owner_id);
  if contenuto_uguale then
    return new;
  end if;

  if public.is_admin() then
    null;
  elsif auth.uid() = old.owner_id then
    if new.visibilita <> old.visibilita or new.sezione is distinct from old.sezione then
      raise exception 'Visibilità non modificabile';
    end if;
    if new.nascosto <> old.nascosto then
      raise exception 'Solo la moderazione può nascondere un materiale';
    end if;
    if new.in_evidenza <> old.in_evidenza then
      raise exception 'Solo lo staff può fissare un materiale in evidenza';
    end if;
    if new.owner_id <> old.owner_id then
      raise exception 'Proprietario non modificabile';
    end if;
  elsif public.is_staff() then
    -- Docente: può solo fissare o togliere dall'evidenza
    if (new.titolo, new.descrizione, new.materia, new.tag, new.visibilita, new.sezione,
        new.file_path, new.file_nome, new.mime, new.dimensione, new.nascosto, new.owner_id)
       is distinct from
       (old.titolo, old.descrizione, old.materia, old.tag, old.visibilita, old.sezione,
        old.file_path, old.file_nome, old.mime, old.dimensione, old.nascosto, old.owner_id) then
      raise exception 'Il docente può solo fissare il materiale in evidenza';
    end if;
  else
    raise exception 'Operazione non consentita';
  end if;

  if new.file_path <> old.file_path then
    insert into public.material_versions (material_id, versione, file_path, file_nome, mime, dimensione)
    values (old.id, old.versione, old.file_path, old.file_nome, old.mime, old.dimensione);
    new.versione := old.versione + 1;
  end if;

  if new.nascosto is distinct from old.nascosto or new.in_evidenza is distinct from old.in_evidenza then
    insert into public.audit_log (azione, oggetto, dettagli)
    values ('moderazione', old.id::text,
            jsonb_build_object('nascosto', new.nascosto, 'in_evidenza', new.in_evidenza, 'da_uid', auth.uid()));
  end if;

  new.updated_at := now();
  return new;
end $$;

create policy "materiali: staff fissa" on public.materials for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- 6. Audit su segnalazioni, cambi di ruolo, eliminazioni
create or replace function public.audit_segnalazione() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stato is distinct from old.stato then
    insert into public.audit_log (azione, oggetto, dettagli)
    values ('segnalazione_' || new.stato, new.id::text,
            jsonb_build_object('materiale', new.material_id, 'da_uid', auth.uid()));
  end if;
  return new;
end $$;
drop trigger if exists trg_audit_segnalazione on public.material_reports;
create trigger trg_audit_segnalazione after update on public.material_reports
  for each row execute function public.audit_segnalazione();

create or replace function public.audit_ruolo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ruolo is distinct from old.ruolo then
    insert into public.audit_log (azione, oggetto, dettagli)
    values ('cambio_ruolo', new.id::text,
            jsonb_build_object('da', old.ruolo, 'a', new.ruolo, 'da_uid', auth.uid()));
  end if;
  return new;
end $$;
drop trigger if exists trg_audit_ruolo on public.profiles;
create trigger trg_audit_ruolo after update on public.profiles
  for each row execute function public.audit_ruolo();

create or replace function public.audit_eliminazione() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (azione, oggetto, dettagli)
  values ('materiale_eliminato', old.id::text,
          jsonb_build_object('titolo', old.titolo, 'owner', old.owner_id, 'da_uid', auth.uid()));
  return old;
end $$;
drop trigger if exists trg_audit_eliminazione on public.materials;
create trigger trg_audit_eliminazione after delete on public.materials
  for each row execute function public.audit_eliminazione();

-- 7. Raccolte personali
create table if not exists public.raccolte (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  created_at timestamptz not null default now()
);
create table if not exists public.raccolta_materiali (
  raccolta_id uuid not null references public.raccolte(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (raccolta_id, material_id)
);
alter table public.raccolte enable row level security;
alter table public.raccolta_materiali enable row level security;

create policy "raccolte: solo mie" on public.raccolte for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "raccolta materiali: solo nelle mie raccolte e materiali visibili" on public.raccolta_materiali
  for all to authenticated
  using (exists (select 1 from public.raccolte r where r.id = raccolta_id and r.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.raccolte r where r.id = raccolta_id and r.owner_id = auth.uid())
    and exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m))
  );

-- 8. Statistiche (solo admin)
create or replace function public.statistiche_admin() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Riservato agli admin';
  end if;
  return jsonb_build_object(
    'utenti', (select count(*) from public.profiles),
    'materiali', (select count(*) from public.materials),
    'nascosti', (select count(*) from public.materials where nascosto),
    'segnalazioni_aperte', (select count(*) from public.material_reports where stato = 'aperta'),
    'download_totali', (select coalesce(sum(download_count), 0) from public.materials),
    'per_sezione', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                    from (select coalesce(sezione, 'istituto') as k, count(*) as n
                          from public.materials group by 1) s)
  );
end $$;

-- 9. Hardening dei permessi: nessuna funzione di sicurezza eseguibile da anonimi
revoke execute on function public.is_admin(), public.is_staff(), public.puo_vedere(public.materials),
  public.registra_download(uuid), public.statistiche_admin() from public, anon;
grant execute on function public.is_admin(), public.is_staff(), public.puo_vedere(public.materials),
  public.registra_download(uuid), public.statistiche_admin() to authenticated;
