-- =====================================================================
-- Cav Materials: profili, materiali, versioni, commenti, voti, preferiti,
-- segnalazioni, storage privato e regole di accesso (RLS).
-- Regola di visibilità: solo l'autore, gli admin, o gli utenti della
-- stessa sezione (classe) o chiunque per i materiali "istituto".
-- =====================================================================

-- PROFILI -------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  cognome text not null default '',
  sezione text check (sezione in ('A','B','C','D','E','F','G','H')),
  ruolo text not null default 'studente' check (ruolo in ('studente','admin')),
  consenso_versione text,
  consenso_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "profilo: leggo il mio" on public.profiles for select to authenticated
  using (id = auth.uid());

-- Lo studente può cambiare solo nome e cognome; sezione e ruolo li decide la segreteria
revoke update on public.profiles from authenticated;
grant update (nome, cognome) on public.profiles to authenticated;
create policy "profilo: aggiorno il mio" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Nomi pubblici (per mostrare l'autore, senza esporre altro)
create or replace view public.profili_pubblici as
  select id, nome, cognome, sezione from public.profiles;
grant select on public.profili_pubblici to authenticated;

-- Crea il profilo alla registrazione e impone il dominio @lcavour.it
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lower(new.email) not like '%@lcavour.it' then
    raise exception 'Usa la mail istituzionale @lcavour.it';
  end if;
  insert into public.profiles (id, nome, cognome, sezione, consenso_versione, consenso_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce(new.raw_user_meta_data->>'cognome', ''),
    nullif(new.raw_user_meta_data->>'sezione', ''),
    new.raw_user_meta_data->>'consenso_versione',
    now()
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.ruolo = 'admin');
$$;

-- MATERIALI -----------------------------------------------------------
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  titolo text not null check (char_length(titolo) between 1 and 150),
  descrizione text not null default '' check (char_length(descrizione) <= 2000),
  materia text not null default 'Altro',
  tag text[] not null default '{}',
  visibilita text not null check (visibilita in ('classe','istituto')),
  sezione text check (sezione in ('A','B','C','D','E','F','G','H')),
  file_path text not null unique,
  file_nome text not null,
  mime text not null default 'application/octet-stream',
  dimensione bigint not null default 0 check (dimensione >= 0),
  versione int not null default 1,
  download_count int not null default 0,
  nascosto boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint classe_ha_sezione check ((visibilita = 'classe') = (sezione is not null))
);

create table if not exists public.material_versions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  versione int not null,
  file_path text not null unique,
  file_nome text not null,
  mime text not null,
  dimensione bigint not null,
  created_at timestamptz not null default now()
);

-- Chi può vedere un materiale
create or replace function public.puo_vedere(m public.materials) returns boolean
language sql stable security definer set search_path = public as $$
  select m.owner_id = auth.uid()
      or public.is_admin()
      or (not m.nascosto and (
           m.visibilita = 'istituto'
           or m.sezione = (select p.sezione from public.profiles p where p.id = auth.uid())
         ));
$$;

-- Alla pubblicazione la sezione viene presa dal profilo (non dal browser)
create or replace function public.prepara_materiale() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  if new.visibilita = 'classe' then
    select p.sezione into s from public.profiles p where p.id = new.owner_id;
    if s is null then
      raise exception 'Imposta la tua sezione prima di caricare per la classe';
    end if;
    new.sezione := s;
  else
    new.sezione := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_prepara on public.materials;
create trigger trg_prepara before insert on public.materials
  for each row execute function public.prepara_materiale();

-- Gestisce gli update: versioni automatiche, e blocchi per chi non è admin
create or replace function public.gestisci_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    if new.visibilita <> old.visibilita or new.sezione is distinct from old.sezione then
      raise exception 'Visibilità non modificabile';
    end if;
    if new.nascosto <> old.nascosto then
      raise exception 'Solo la moderazione può nascondere un materiale';
    end if;
  end if;
  if new.file_path <> old.file_path then
    insert into public.material_versions (material_id, versione, file_path, file_nome, mime, dimensione)
    values (old.id, old.versione, old.file_path, old.file_nome, old.mime, old.dimensione);
    new.versione := old.versione + 1;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_update on public.materials;
create trigger trg_update before update on public.materials
  for each row execute function public.gestisci_update();

alter table public.materials enable row level security;
alter table public.material_versions enable row level security;

create policy "materiali: leggo se visibili" on public.materials for select to authenticated
  using (public.puo_vedere(materials));
create policy "materiali: carico i miei" on public.materials for insert to authenticated
  with check (owner_id = auth.uid());
create policy "materiali: modifico i miei o admin" on public.materials for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());
create policy "materiali: elimino i miei o admin" on public.materials for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin());

create policy "versioni: leggo se vedo il materiale" on public.material_versions for select to authenticated
  using (exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m)));

-- Vista con voto medio e contatori (rispetta le RLS del chiamante)
create or replace view public.materiali_view with (security_invoker = true) as
select m.*,
  coalesce((select round(avg(r.stars)::numeric, 1) from public.material_ratings r where r.material_id = m.id), 0) as voto_medio,
  (select count(*) from public.material_ratings r where r.material_id = m.id)::int as voti_count,
  (select count(*) from public.material_comments c where c.material_id = m.id)::int as commenti_count
from public.materials m;
grant select on public.materiali_view to authenticated;

-- Contatore download (sicuro: incrementa solo se il materiale è visibile)
create or replace function public.registra_download(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.materials m set download_count = m.download_count + 1
  where m.id = p_id and public.puo_vedere(m);
$$;
grant execute on function public.registra_download(uuid) to authenticated;

-- COMMENTI, VOTI, PREFERITI, SEGNALAZIONI ----------------------------
create table if not exists public.material_comments (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.material_ratings (
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (material_id, user_id)
);

create table if not exists public.material_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, material_id)
);

create table if not exists public.material_reports (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  motivo text not null check (char_length(motivo) between 3 and 500),
  stato text not null default 'aperta' check (stato in ('aperta','chiusa')),
  created_at timestamptz not null default now(),
  unique (material_id, user_id)
);

alter table public.material_comments enable row level security;
alter table public.material_ratings enable row level security;
alter table public.material_favorites enable row level security;
alter table public.material_reports enable row level security;

create policy "commenti: leggo" on public.material_comments for select to authenticated
  using (exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m)));
create policy "commenti: scrivo" on public.material_comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m)));
create policy "commenti: elimino i miei o admin" on public.material_comments for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "voti: leggo" on public.material_ratings for select to authenticated
  using (exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m)));
create policy "voti: scrivo" on public.material_ratings for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m)));
create policy "voti: modifico i miei" on public.material_ratings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "preferiti: solo miei" on public.material_favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "segnalazioni: scrivo" on public.material_reports for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m)));
create policy "segnalazioni: leggo le mie o admin" on public.material_reports for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "segnalazioni: chiude admin" on public.material_reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- STORAGE PRIVATO -----------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('materials', 'materials', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Ogni file sta nella cartella dell'autore: <uid>/<nome>
create policy "file: carico nella mia cartella" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "file: leggo se visibili" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and (
    exists (select 1 from public.materials m where m.file_path = storage.objects.name and public.puo_vedere(m))
    or exists (select 1 from public.material_versions v join public.materials m on m.id = v.material_id
               where v.file_path = storage.objects.name and public.puo_vedere(m))
  ));

create policy "file: elimino i miei o admin" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
