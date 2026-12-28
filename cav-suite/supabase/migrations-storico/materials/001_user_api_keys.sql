-- Chiavi personali degli utenti, cifrate (AES-256-GCM) dalle Edge Functions.
-- RLS attivo senza policy: il browser non legge né scrive questa tabella.
-- Solo le Edge Functions (service role) accedono.
create table if not exists public.user_api_keys (
  user_id    uuid not null references auth.users(id) on delete cascade,
  provider   text not null,
  key_enc    text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, provider)
);
alter table public.user_api_keys enable row level security;
