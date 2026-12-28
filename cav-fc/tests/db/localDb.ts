// Postgres locale in memoria (PGlite) con il minimo di Supabase necessario alle migrazioni.
// Serve a provare funzioni, trigger e permessi con utenti finti SENZA toccare il progetto remoto.
// Non sostituisce una prova sul progetto reale: Auth, Storage API e PostgREST qui non esistono.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text, email_change text default '', phone text, encrypted_password text,
  raw_user_meta_data jsonb default '{}'::jsonb, banned_until timestamptz, deleted_at timestamptz,
  email_confirmed_at timestamptz default now(), created_at timestamptz default now()
);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade);
create table auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, delete on storage.objects to authenticated;
grant select on storage.objects to anon;
`;

export const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations');

export class LocalDb {
  private constructor(readonly pg: PGlite) {}

  static async create(): Promise<LocalDb> {
    const pg = await PGlite.create({ extensions: { pgcrypto } });
    await pg.exec(SUPABASE_STUB);
    const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      try {
        await pg.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
      } catch (err) {
        throw new Error(`${file}: ${(err as Error).message}`);
      }
    }
    return new LocalDb(pg);
  }

  /** SQL eseguito come proprietario del database (preparazione e controlli). */
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.pg.query<T>(sql, params)).rows;
  }

  /** SQL eseguito come utente autenticato, con i suoi permessi. aal2 = secondo fattore verificato. */
  async as<T = Record<string, unknown>>(
    userId: string | null, sql: string, params: unknown[] = [], aal: 'aal1' | 'aal2' = 'aal1',
  ): Promise<T[]> {
    const claims = userId ? JSON.stringify({ sub: userId, aal, role: 'authenticated' }) : '';
    await this.pg.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
    await this.pg.exec(`set role ${userId ? 'authenticated' : 'anon'}`);
    try {
      return (await this.pg.query<T>(sql, params)).rows;
    } finally {
      await this.pg.exec(`reset role; select set_config('request.jwt.claims', '', false)`);
    }
  }

  /** Utente confermato con classe e nickname, solo nel database locale. */
  async user(nickname: string, roles: string[] = []): Promise<string> {
    const [row] = await this.admin<{ id: string }>(
      `insert into auth.users (email) values ($1) returning id`, [`${nickname.toLowerCase()}@lcavour.it`]);
    await this.as(row.id, `select public.set_my_class(3::smallint, 'B')`);
    await this.as(row.id, `select public.set_my_nickname($1)`, [nickname]);
    for (const role of roles) {
      await this.admin(`insert into core.user_roles (user_id, role) values ($1, $2::core.app_role)`, [row.id, role]);
    }
    return row.id;
  }
}
