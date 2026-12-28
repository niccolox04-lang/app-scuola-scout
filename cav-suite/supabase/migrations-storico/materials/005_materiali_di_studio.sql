-- 005: materiali di studio generati dall'AI e allegati a un materiale.
-- Sono visibili a chiunque possa vedere il materiale principale (salvo nascosti).
create table if not exists public.materiale_derivati (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('riassunto','schema','flashcard','quiz')),
  titolo text not null check (char_length(titolo) between 1 and 150),
  contenuto jsonb not null check (pg_column_size(contenuto) <= 40000),
  generato_da_ai boolean not null default true check (generato_da_ai = true),
  verificato_da uuid references auth.users(id) on delete set null,
  nascosto boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists derivati_material on public.materiale_derivati (material_id);
alter table public.materiale_derivati enable row level security;

create or replace function public.puo_vedere_derivato(d public.materiale_derivati) returns boolean
language sql stable security definer set search_path = public as $$
  select d.owner_id = auth.uid()
      or public.is_admin()
      or (not d.nascosto and exists (
           select 1 from public.materials m where m.id = d.material_id and public.puo_vedere(m)));
$$;

create policy "derivati: leggo se visibili" on public.materiale_derivati for select to authenticated
  using (public.puo_vedere_derivato(materiale_derivati));

create policy "derivati: creo sul materiale che vedo" on public.materiale_derivati for insert to authenticated
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.materials m where m.id = material_id and public.puo_vedere(m))
  );

create policy "derivati: aggiorno staff o autore" on public.materiale_derivati for update to authenticated
  using (owner_id = auth.uid() or public.is_staff())
  with check (owner_id = auth.uid() or public.is_staff());

create policy "derivati: elimino autore o admin" on public.materiale_derivati for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- Regole applicate dal database, non dal browser
create or replace function public.gestisci_derivato() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.materiale_derivati where material_id = new.material_id) >= 50 then
      raise exception 'Limite di materiali di studio raggiunto per questo materiale';
    end if;
    return new;
  end if;

  if public.is_admin() then
    if new.nascosto <> old.nascosto then
      insert into public.audit_log (azione, oggetto, dettagli)
      values ('derivato_nascosto', old.id::text, jsonb_build_object('nascosto', new.nascosto, 'da_uid', auth.uid()));
    end if;
    return new;
  end if;

  -- Autore e staff: non possono cambiare contenuto, tipo, materiale, autore né nascondere
  if new.contenuto is distinct from old.contenuto or new.tipo <> old.tipo
     or new.material_id <> old.material_id or new.owner_id <> old.owner_id then
    raise exception 'Il contenuto generato non è modificabile';
  end if;
  if new.nascosto <> old.nascosto then
    raise exception 'Solo la moderazione può nascondere un materiale di studio';
  end if;
  -- Verifica: solo lo staff, e solo con il proprio id
  if new.verificato_da is distinct from old.verificato_da then
    if not public.is_staff() then
      raise exception 'Solo lo staff può verificare un contenuto';
    end if;
    if new.verificato_da is not null and new.verificato_da <> auth.uid() then
      raise exception 'Verifica non valida';
    end if;
    insert into public.audit_log (azione, oggetto, dettagli)
    values ('derivato_verifica', old.id::text, jsonb_build_object('verificato', new.verificato_da is not null, 'da_uid', auth.uid()));
  end if;
  return new;
end $$;

drop trigger if exists trg_derivato on public.materiale_derivati;
create trigger trg_derivato before insert or update on public.materiale_derivati
  for each row execute function public.gestisci_derivato();

revoke execute on function public.puo_vedere_derivato(public.materiale_derivati) from public, anon;
grant execute on function public.puo_vedere_derivato(public.materiale_derivati) to authenticated;
