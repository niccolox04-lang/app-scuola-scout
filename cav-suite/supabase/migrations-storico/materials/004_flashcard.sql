-- 004: flashcard di ripasso (metodo a scatole). Solo il proprietario le vede e le modifica.
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid references public.materials(id) on delete set null,
  domanda text not null check (char_length(domanda) between 1 and 500),
  risposta text not null check (char_length(risposta) between 1 and 1000),
  scatola smallint not null default 1 check (scatola between 1 and 5),
  prossima date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists flashcards_owner_prossima on public.flashcards (owner_id, prossima);
alter table public.flashcards enable row level security;

create policy "flashcard: solo mie" on public.flashcards for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Limite per utente, contro abusi e spam
create or replace function public.limita_flashcard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.flashcards where owner_id = new.owner_id) >= 2000 then
    raise exception 'Limite di flashcard raggiunto';
  end if;
  return new;
end $$;
drop trigger if exists trg_limita_flashcard on public.flashcards;
create trigger trg_limita_flashcard before insert on public.flashcards
  for each row execute function public.limita_flashcard();
