-- 006: hardening.
-- a) Lo staff (docenti e admin) agisce solo con verifica in due passaggi (aal2)
-- b) Quote per gli usi dell'AI, lette e scritte solo dal service role
-- c) Limiti di caricamento per utente (numero giornaliero e spazio totale)
-- d) Nomi pubblici minimizzati: solo l'iniziale del cognome

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.ruolo = 'admin')
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.ruolo in ('docente','admin'))
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_time on public.ai_usage (user_id, created_at);
alter table public.ai_usage enable row level security;
-- Nessuna policy: la tabella è accessibile solo al service role delle Edge Functions

create or replace function public.limita_upload() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.materials
      where owner_id = new.owner_id and created_at > now() - interval '1 day') >= 100 then
    raise exception 'Limite giornaliero di caricamenti raggiunto';
  end if;
  if (select coalesce(sum(dimensione), 0) from public.materials where owner_id = new.owner_id) + new.dimensione > 2147483648 then
    raise exception 'Spazio massimo raggiunto (2 GB)';
  end if;
  return new;
end $$;

drop trigger if exists trg_limita_upload on public.materials;
create trigger trg_limita_upload before insert on public.materials
  for each row execute function public.limita_upload();

create or replace view public.profili_pubblici as
  select id,
         nome,
         case when cognome = '' then '' else left(cognome, 1) || '.' end as cognome,
         sezione
  from public.profiles;
grant select on public.profili_pubblici to authenticated;
