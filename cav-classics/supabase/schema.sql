-- Schema base (collegamento Supabase successivo). Eseguire nello SQL editor.
create table profiles (id uuid primary key references auth.users on delete cascade, display_name text, school_year text, goals text, created_at timestamptz default now());
create table user_progress (id bigserial primary key, user_id uuid not null references auth.users on delete cascade, lang text check (lang in ('grc','lat')) not null, lesson_id text not null, xp int not null default 0, completed_at timestamptz default now(), unique(user_id,lesson_id));
create table translations (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, lang text not null, source_text text not null, user_translation text, score numeric, created_at timestamptz default now());
create table user_errors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, category text not null, rule_id text, note text, created_at timestamptz default now());
create table user_vocabulary (id bigserial primary key, user_id uuid not null references auth.users on delete cascade, lang text not null, lemma text not null, ease real default 2.5, interval_days int default 0, due_at timestamptz default now(), unique(user_id,lang,lemma));
create index on user_errors(user_id, category); create index on user_vocabulary(user_id, due_at);
do $$ declare t text; c text; begin foreach t in array array['profiles','user_progress','translations','user_errors','user_vocabulary'] loop
  c := case when t='profiles' then 'id' else 'user_id' end;
  execute format('alter table %I enable row level security', t);
  execute format('create policy "own rows" on %I for all using (%I = auth.uid()) with check (%I = auth.uid())', t, c, c);
end loop; end $$;
-- Da aggiungere: languages, learning_paths, units, lessons, exercises, exercise_attempts, vocabulary, translation_words, achievements, user_achievements, study_sessions, authors, literary_works, literary_passages.
