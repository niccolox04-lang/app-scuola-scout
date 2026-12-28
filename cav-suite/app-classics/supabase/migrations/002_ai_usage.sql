-- Registro del traffico AI (scritto solo dalla Netlify Function con la service-role key).
-- RLS attiva e NESSUNA policy: browser e utenti non possono leggere ne' scrivere nulla.
create table if not exists public.ai_usage (
  id bigserial primary key,
  ts timestamptz not null default now(),
  provider text, model text, kid text,
  ok boolean not null, ms int, err text,
  cached boolean not null default false,
  final boolean not null default false,   -- true = ultima riga di una richiesta utente
  ip_hash text                            -- hash con sale, non l'IP
);
create index if not exists ai_usage_ts_idx on public.ai_usage (ts desc);
alter table public.ai_usage enable row level security;
