// TEST SU DATABASE LOCALE (PGlite = vero motore PostgreSQL in WebAssembly) con schema Supabase SIMULATO:
// le tabelle di `storage`, `auth` e `core` sono ricostruite a mano, ma le funzioni, i trigger e le policy di Materials sono quelli
// letti dal database remoto il 06/12/2026, e le migrazioni 025/026/027/rollback sono i file REALI del progetto.
// Limite: PGlite ha una sola connessione, quindi i veri upload simultanei (lock tra transazioni) NON sono provabili qui.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const SQL = (f: string) => readFileSync(`../proposte-sessioni/${f}`, "utf8");
let ok = 0, ko = 0;
const t = (nome: string, cond: boolean, extra = "") => { cond ? ok++ : ko++; console.log((cond ? "PASS " : "FAIL ") + nome + (extra ? " — " + extra : "")); };
const MB = 1024 * 1024;
const db = new PGlite();
const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as any[];
const err = async (sql: string, params: unknown[] = []): Promise<string | null> => { try { await db.query(sql, params); return null; } catch (e) { return String((e as Error).message); } };
const errx = async (sql: string): Promise<string | null> => { try { await db.exec(sql); return null; } catch (e) { return String((e as Error).message); } };
const ID = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const A = ID(1), B = ID(2), C = ID(3);
const come = async (uid: string | null, ruolo = "authenticated") => { await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]); await db.exec(`set role ${ruolo}`); };
const torna = async () => { await db.exec("reset role"); await db.query(`select set_config('request.jwt.claim.sub','',false)`); };
const ogg = (uid: string, nome: string, byte: number, giorniFa = 0) => db.query(`insert into storage.objects (bucket_id, name, metadata, created_at) values ('materiali', $1, jsonb_build_object('size', $2::bigint, 'mimetype','application/pdf'), now() - ($3 || ' days')::interval)`, [`${uid}/${nome}`, byte, String(giorniFa)]);

// ---------- schema simulato + definizioni REALI di Materials (lette dal remoto)
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid, created_at timestamptz default now(), updated_at timestamptz default now(), metadata jsonb);
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$ declare _parts text[]; begin select string_to_array(name, '/') into _parts; return _parts[1 : array_length(_parts,1) - 1]; end $$;
create function storage.protect_delete() returns trigger language plpgsql as $$ begin if coalesce(current_setting('storage.allow_delete_query', true), 'false') != 'true' then raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.' using errcode = '42501'; end if; return null; end $$;
create trigger protect_objects_delete before delete on storage.objects for each statement execute function storage.protect_delete();
insert into storage.buckets (id, file_size_limit) values ('materiali', 52428800);
create schema core; create table core.profili (id uuid primary key, nome text, cognome text, sezione char(1), ruolo text default 'studente', sospeso boolean default false, creato_il timestamptz default now());
create table core.admin_autorizzati (email text primary key, attivo boolean not null default true);
insert into core.admin_autorizzati (email) values ('admin1@lcavour.it'), ('admin2@lcavour.it');
create table public.materiali_materiali (id uuid default gen_random_uuid() primary key, owner_id uuid references auth.users(id) on delete cascade, titolo text, descrizione text default '', materia text default 'Altro', tag text[] default '{}', visibilita text, sezione text, file_path text, file_nome text, mime text default 'application/octet-stream', dimensione bigint default 0, versione int default 1, download_count int default 0, nascosto boolean default false, in_evidenza boolean default false, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.materiali_versioni (id uuid default gen_random_uuid() primary key, materiale_id uuid references public.materiali_materiali(id) on delete cascade, versione int, file_path text, file_nome text, mime text, dimensione bigint, created_at timestamptz default now());
create table public.materiali_registro (id bigint generated always as identity primary key, ts timestamptz default now(), azione text, oggetto text, dettagli jsonb);
create function public.materiali_is_staff() returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from core.profili p where p.id = auth.uid() and p.ruolo in ('docente','admin')); $$;
create function public.materiali_is_admin() returns boolean language sql stable security definer set search_path to '' as $$ select exists (select 1 from core.profili p join auth.users u on u.id = p.id where p.id = auth.uid() and p.ruolo = 'admin' and not p.sospeso and exists (select 1 from core.admin_autorizzati a where a.email = lower(u.email) and a.attivo)); $$;
create function public.materiali_mia_sezione() returns text language sql stable security definer set search_path to '' as $$ select p.sezione::text from core.profili p where p.id = auth.uid(); $$;
create function public.materiali_puo_vedere(m public.materiali_materiali) returns boolean language sql stable security definer set search_path to '' as $$
  select m.owner_id = auth.uid() or public.materiali_is_admin() or (not m.nascosto and (m.visibilita = 'istituto' or public.materiali_is_staff() or m.sezione = public.materiali_mia_sezione())); $$;
create function public.admin_center_ok() returns boolean language sql as $$ select true $$;
-- trigger esistenti sul remoto (definizioni originali)
create function public.materiali_aggiornamento() returns trigger language plpgsql security definer set search_path to '' as $$ begin
  if new.owner_id <> old.owner_id then raise exception 'Il proprietario non si può cambiare'; end if;
  if new.file_path <> old.file_path then raise exception 'Il file non si può sostituire: carica una nuova versione'; end if;
  if (new.in_evidenza <> old.in_evidenza or new.nascosto <> old.nascosto) and not public.materiali_is_staff() then raise exception 'Solo lo staff può nascondere o mettere in evidenza un materiale'; end if;
  if (new.visibilita <> old.visibilita or new.sezione is distinct from old.sezione) and old.owner_id <> auth.uid() then raise exception 'Solo l''autore può cambiare la visibilità'; end if;
  new.updated_at := now(); return new; end $$;
create function public.materiali_limiti() returns trigger language plpgsql security definer set search_path to '' as $$ declare n int; occupato bigint; begin
  select count(*) into n from public.materiali_materiali where owner_id = new.owner_id and created_at > now() - interval '1 day';
  if n >= 100 then raise exception 'Limite giornaliero raggiunto (100 file al giorno)'; end if;
  select coalesce(sum(dimensione),0) into occupato from public.materiali_materiali where owner_id = new.owner_id;
  if occupato + new.dimensione > 157286400 then raise exception 'Spazio personale esaurito (150 MB)'; end if; return new; end $$;
create function public.materiali_elimina_file() returns trigger language plpgsql security definer set search_path to '' as $$ begin
  delete from storage.objects where bucket_id = 'materiali' and name = old.file_path;
  delete from storage.objects where bucket_id = 'materiali' and name in (select v.file_path from public.materiali_versioni v where v.materiale_id = old.id);
  insert into public.materiali_registro (azione, oggetto, dettagli) values ('eliminazione_materiale', old.id::text, jsonb_build_object('titolo', old.titolo, 'autore', old.owner_id)); return old; end $$;
create function public.materiali_prepara() returns trigger language plpgsql security definer set search_path to '' as $$ declare s text; begin
  if new.visibilita = 'classe' then select p.sezione::text into s from core.profili p where p.id = new.owner_id; if s is null then raise exception 'Imposta la tua sezione prima di caricare per la classe'; end if; new.sezione := s; else new.sezione := null; end if; return new; end $$;
create trigger materiali_aggiornamento_trg before update on public.materiali_materiali for each row execute function public.materiali_aggiornamento();
create trigger materiali_limiti_trg before insert on public.materiali_materiali for each row execute function public.materiali_limiti();
create trigger materiali_elimina_file_trg after delete on public.materiali_materiali for each row execute function public.materiali_elimina_file();
create trigger materiali_prepara_trg before insert on public.materiali_materiali for each row execute function public.materiali_prepara();
-- policy esistenti sul remoto
alter table storage.objects enable row level security; alter table public.materiali_materiali enable row level security; alter table public.materiali_versioni enable row level security;
create policy materiali_file_carica on storage.objects for insert to authenticated with check (bucket_id = 'materiali' and (storage.foldername(name))[1] = auth.uid()::text);
create policy materiali_file_elimina on storage.objects for delete to authenticated using (bucket_id = 'materiali' and (storage.foldername(name))[1] = auth.uid()::text);
create policy materiali_file_leggi on storage.objects for select to authenticated using (bucket_id = 'materiali' and exists (select 1 from public.materiali_materiali m where m.file_path = objects.name and public.materiali_puo_vedere(m)));
create policy mat_inserisci on public.materiali_materiali for insert to authenticated with check (owner_id = auth.uid());
create policy mat_lettura on public.materiali_materiali for select to authenticated using (public.materiali_puo_vedere(materiali_materiali));
create policy mat_modifica on public.materiali_materiali for update to authenticated using (owner_id = auth.uid() or public.materiali_is_staff()) with check (true);
create policy mat_elimina on public.materiali_materiali for delete to authenticated using (owner_id = auth.uid() or public.materiali_is_admin());
create policy mat_versioni_inserisci on public.materiali_versioni for insert to authenticated with check (exists (select 1 from public.materiali_materiali m where m.id = materiali_versioni.materiale_id and m.owner_id = auth.uid()));
create policy mat_versioni_lettura on public.materiali_versioni for select to authenticated using (exists (select 1 from public.materiali_materiali m where m.id = materiali_versioni.materiale_id and public.materiali_puo_vedere(m)));
grant usage on schema auth, storage, core, public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema storage, public to authenticated;
grant select, insert, update, delete on all tables in schema storage to service_role; -- come in produzione: nessun SELECT sulle tabelle materiali_*
grant execute on all functions in schema public, storage, auth to authenticated, anon, service_role;
-- come in produzione: le funzioni create DOPO non danno EXECUTE a nessuno, e file_path ha gia' un vincolo UNIQUE
alter default privileges revoke execute on functions from public;
alter table public.materiali_materiali add constraint materiali_materiali_file_path_key unique (file_path);
alter table public.materiali_versioni add constraint materiali_versioni_file_path_key unique (file_path);
insert into auth.users (id, email) values ('${A}', 'a@lcavour.it'), ('${B}', 'b@lcavour.it'), ('${C}', 'c@lcavour.it');
insert into core.profili (id, nome, cognome, sezione) values ('${A}', 'Anna', 'Rossi', 'A'), ('${B}', 'Bruno', 'Bianchi', 'B'), ('${C}', 'Carla', 'Verdi', 'A');
`);
await db.exec(SQL("025_limiti_spazio_materiali.sql")); // stato remoto attuale

// ================= S. difetto (a): eliminazione materiale PRIMA della 026
await ogg(A, "vecchio.pdf", 1000);
await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome, dimensione) values ($1, 'Da eliminare', 'istituto', $2, 'v.pdf', 1000)`, [A, `${A}/vecchio.pdf`]);
await db.query(`set role authenticated`); await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [A]);
const e0 = await err(`delete from public.materiali_materiali where titolo = 'Da eliminare'`); await torna();
t("S1 [difetto a] PRIMA della 026 l'eliminazione di un materiale fallisce (42501 da storage.protect_delete)", !!e0 && /Direct deletion|not allowed/i.test(e0), e0 ?? "nessun errore");

// ================= applicazione 026 (file reale) e idempotenza
const aggPrima = (await q(`select md5(prosrc) h from pg_proc where proname='materiali_aggiornamento'`))[0].h;
const e1 = await errx(SQL("026_materials_quote_orfani_storage_admin.sql")); t("S2 la migrazione 026 si applica senza errori su schema equivalente al remoto", e1 === null, e1 ?? "");
const e2 = await errx(SQL("026_materials_quote_orfani_storage_admin.sql")); t("S3 la 026 e' idempotente (seconda applicazione senza errori)", e2 === null, e2 ?? "");
t("S3b bucket: limite 5 MB e solo i MIME consentiti", (await q(`select file_size_limit, array_length(allowed_mime_types,1) n from storage.buckets where id='materiali'`))[0].file_size_limit == 5 * MB && (await q(`select array_length(allowed_mime_types,1) n from storage.buckets where id='materiali'`))[0].n === 14);

await come(A); const e3 = await err(`delete from public.materiali_materiali where titolo = 'Da eliminare'`); await torna();
t("S4 [difetto a] DOPO la 026 l'eliminazione del materiale funziona e viene registrata", e3 === null && (await q(`select count(*)::int n from public.materiali_registro where azione='eliminazione_materiale'`))[0].n === 1, e3 ?? "");
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where bucket_id='materiali'; select set_config('storage.allow_delete_query','false',false)`);

// ================= quote server-side
const insOgg = (uid: string, nome: string, byte: number) => err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${uid}/${nome}', jsonb_build_object('size', ${byte}::bigint))`);
t("S5 file oltre 5 MB rifiutato dal trigger", /53100|troppo grande/i.test((await insOgg(A, "enorme.pdf", 5 * MB + 1)) ?? ""));
t("S5b file di esattamente 5 MB accettato", (await insOgg(A, "cinque.pdf", 5 * MB)) === null);
t("S6 14 MB personali + 1 MB = 15 MB: accettato", (await insOgg(A, "b.pdf", 5 * MB)) === null && (await insOgg(A, "c.pdf", 4 * MB)) === null && (await insOgg(A, "d.pdf", 1 * MB)) === null);
const eq = await insOgg(A, "e.pdf", 1); t("S6b oltre 15 MB personali: rifiutato con messaggio chiaro", !!eq && /Spazio personale esaurito/.test(eq), eq ?? "");
t("S6c altri utenti non sono toccati dalla quota di A", (await insOgg(B, "x.pdf", 5 * MB)) === null);
// tetto globale: riempio con molti utenti (trigger disattivato per il carico), poi provo a superare 800 MB
await db.exec(`delete from storage.objects` ).catch(() => undefined);
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; select set_config('storage.allow_delete_query','false',false)`);
await db.exec(`set session_replication_role = replica`);
for (let i = 0; i < 53; i++) await db.query(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', $1, jsonb_build_object('size', $2::bigint))`, [`${ID(100 + i)}/blocco.pdf`, 15 * MB]);
await db.exec(`set session_replication_role = origin`);
const totale = (await q(`select sum((metadata->>'size')::bigint) s from storage.objects`))[0].s; // 795 MB
t("S7a precondizione: 795 MB occupati", Number(totale) === 795 * MB);
t("S7 sotto il tetto globale (795 + 5 = 800 MB): accettato", (await insOgg(A, "g1.pdf", 5 * MB)) === null);
const eg = await insOgg(B, "g2.pdf", 1); t("S7b oltre 800 MB globali: rifiutato", !!eg && /Archivio della scuola pieno/.test(eg), eg ?? "");
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where name like '${A}/g1.pdf'; select set_config('storage.allow_delete_query','false',false)`);
t("S8 i file eliminati liberano subito la quota", (await insOgg(B, "g3.pdf", 5 * MB)) === null);
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; select set_config('storage.allow_delete_query','false',false)`);

// ================= difetto (b): record con percorso/dimensione dichiarati dal client
await ogg(A, "mio.pdf", 2 * MB);
await ogg(B, "di-bruno.pdf", 1 * MB);
await come(A);
const ins = (path: string, dim = 0) => err(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome, dimensione, mime) values ('${A}', 't', 'istituto', '${path}', 'f.pdf', ${dim}, 'text/html')`);
t("S9 [difetto b] record che punta al file di un ALTRO utente: rifiutato", /nella tua cartella/.test((await ins(`${B}/di-bruno.pdf`)) ?? ""));
t("S9b record che punta a un file inesistente: rifiutato", /non trovato nello Storage/.test((await ins(`${A}/non-esiste.pdf`)) ?? ""));
t("S9c record valido accettato", (await ins(`${A}/mio.pdf`, 0)) === null);
const r9 = (await q(`select dimensione, mime from public.materiali_materiali where file_path = '${A}/mio.pdf'`))[0];
t("S9d dimensione e tipo si leggono dallo Storage, non dal client (dichiarati 0 / text/html)", Number(r9.dimensione) === 2 * MB && r9.mime === "application/pdf", JSON.stringify(r9));
t("S9e lo stesso file non puo' essere collegato a due materiali (indice unico)", /unique|duplic/i.test((await ins(`${A}/mio.pdf`)) ?? ""));
await torna();

// ================= difetto (c): sostituzione di un file
await ogg(A, "v2.pdf", 3 * MB); await ogg(B, "bv.pdf", 1 * MB); await ogg(A, "v3.pdf", 1 * MB);
const idMat = (await q(`select id from public.materiali_materiali where file_path = '${A}/mio.pdf'`))[0].id;
await come(A);
t("S10 [difetto c] UPDATE diretto di file_path resta vietato", /non si può sostituire/.test((await err(`update public.materiali_materiali set file_path = '${A}/v2.pdf' where id = '${idMat}'`)) ?? ""));
const nv = (p: string) => err(`select public.materiali_nuova_versione('${idMat}', '${p}', 'v2.pdf', 'application/pdf', 0)`);
t("S10b versioning sospeso: l'autore non puo' eseguire materiali_nuova_versione", /permission denied/.test((await nv(`${A}/v2.pdf`)) ?? ""));
const m10 = (await q(`select file_path, versione from public.materiali_materiali where id = '${idMat}'`))[0];
t("S10c il materiale resta sul file originale e non nasce alcuna versione", m10.file_path === `${A}/mio.pdf` && m10.versione === 1 && (await q(`select id from public.materiali_versioni`)).length === 0, JSON.stringify(m10));
await torna();
const uso = (await q(`select coalesce(sum((metadata->>'size')::bigint),0) s from storage.objects where name like '${A}/%'`))[0].s;
t("S11 sostituzione non conteggiata due volte: la quota e' la somma dei file realmente presenti (mio 2 + v2 3 + v3 1 = 6 MB)", Number(uso) === 6 * MB, `${Number(uso) / MB} MB`);
t("S11b le versioni non possono piu' essere inserite a mano dal client (policy rimossa)", /row-level security|violates/i.test(await (async () => { await come(A); const e = await err(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${idMat}', 9, '${B}/di-bruno.pdf')`); await torna(); return e ?? ""; })()));

// ================= file orfani
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where name not in ('${A}/mio.pdf','${A}/v2.pdf'); select set_config('storage.allow_delete_query','false',false)`);
await ogg(B, "orfano-vecchio.pdf", 1000, 8); await ogg(B, "orfano-6g23h.pdf", 1000, 6.96); await ogg(B, "orfano-7g1h.pdf", 1000, 7.05); await ogg(B, "orfano-recente.pdf", 1000, 0);
await ogg(A, "ref-materiale.pdf", 1000, 30); await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ($1,'ref','istituto',$2,'r.pdf')`, [A, `${A}/ref-materiale.pdf`]);
await ogg(A, "ref-versione.pdf", 1000, 30); await db.query(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ($1, 5, $2)`, [idMat, `${A}/ref-versione.pdf`]);
t("O0 materiali_ha_record riconosce sia i file di materiale sia quelli di versione", (await q(`select public.materiali_ha_record('${A}/ref-materiale.pdf') a, public.materiali_ha_record('${A}/ref-versione.pdf') b`)).every((r) => r.a && r.b));
const orf = (await q(`select percorso from public.materiali_orfani(7)`)).map((r) => r.percorso.split("/")[1]).sort();
t("O1 orfani = solo file senza record e con piu' di 7 giorni", JSON.stringify(orf) === JSON.stringify(["orfano-7g1h.pdf", "orfano-vecchio.pdf"]), orf.join(","));
t("O2 file recenti (<7 giorni) mai candidati, anche se senza record", !orf.includes("orfano-recente.pdf") && !orf.includes("orfano-6g23h.pdf"));
t("O3 file con record di materiale o di versione mai candidati", !orf.includes("ref-materiale.pdf") && !orf.includes("ref-versione.pdf"));
t("O4 un periodo inferiore a 7 giorni viene portato a 7", (await q(`select count(*)::int n from public.materiali_orfani(0)`))[0].n === 2 && (await q(`select count(*)::int n from public.materiali_orfani(-5)`))[0].n === 2);
const cnt = (await q(`select public.materiali_conteggio_oggetti() c`))[0].c; t("O5 conteggio oggetti/orfani coerente", cnt.oggetti === 8 && cnt.orfani === 2, JSON.stringify(cnt));
await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ($1,'tardivo','istituto',$2,'t.pdf')`, [B, `${B}/orfano-vecchio.pdf`]);
t("O6 se un record compare dopo, il file smette di essere orfano", (await q(`select count(*)::int n from public.materiali_orfani(7)`))[0].n === 1);

// ================= Admin Center Storage: soglie sui dati reali
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; select set_config('storage.allow_delete_query','false',false)`);
const soglie: [number, string][] = [[0, "ok"], [559, "ok"], [560, "attenzione"], [679, "attenzione"], [680, "critico"], [759, "critico"], [760, "urgente"], [800, "urgente"]];
let okS = true, det = "";
for (const [mbv, liv] of soglie) {
  await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; select set_config('storage.allow_delete_query','false',false); set session_replication_role = replica`);
  if (mbv) await db.query(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', $1, jsonb_build_object('size', $2::bigint))`, [`${A}/grande.pdf`, mbv * MB]);
  await db.exec(`set session_replication_role = origin`);
  const r = (await q(`select public.admin_center_storage() r`))[0].r; if (r.livello !== liv) { okS = false; det += ` ${mbv}MB→${r.livello}(atteso ${liv})`; }
}
t("A1 admin_center_storage: soglie 70/85/95% alle esatte soglie (559/560/679/680/759/760/800 MB)", okS, det);
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; select set_config('storage.allow_delete_query','false',false)`);
const vuoto = (await q(`select public.admin_center_storage() r`))[0].r; t("A2 con Storage vuoto: 0 file e media non disponibile (null, non zero inventato)", vuoto.file === 0 && vuoto.media === null && vuoto.pulizia.ultima_esecuzione === null);

// ================= permessi
const puo = async (ruolo: string, fn: string) => (await q(`select has_function_privilege('${ruolo}', '${fn}', 'execute') p`))[0].p as boolean;
const soloServer = ["public.materiali_orfani(int)", "public.materiali_pulizia_registra(uuid,text,text,bigint,text,text)", "public.materiali_spazio_di(uuid)", "public.materiali_segnala_upload_fallito_di(uuid,text,text)", "public.materiali_conteggio_oggetti()", "public.materiali_controlla_spazio()"];
let permOk = true, permDet = "";
for (const f of soloServer) for (const r of ["anon", "authenticated"]) if (await puo(r, f)) { permOk = false; permDet += ` ${r}:${f}`; }
t("P1 le funzioni solo-server NON sono eseguibili da anon ne' authenticated", permOk, permDet);
t("P2 anon non puo' eseguire nulla di Materials (spazio, nuova versione, segnalazione, admin storage)", !(await puo("anon", "public.materiali_spazio()")) && !(await puo("anon", "public.materiali_nuova_versione(uuid,text,text,text,bigint)")) && !(await puo("anon", "public.materiali_segnala_upload_fallito(text,text)")) && !(await puo("anon", "public.admin_center_storage()")));
const NV = "public.materiali_nuova_versione(uuid,text,text,text,bigint)";
t("P3a materiali_nuova_versione non eseguibile da anon, authenticated, service_role", !(await puo("anon", NV)) && !(await puo("authenticated", NV)) && !(await puo("service_role", NV)));
t("P3b materiali_aggiornamento identica a prima della 026", (await q(`select md5(prosrc) h from pg_proc where proname='materiali_aggiornamento'`))[0].h === aggPrima);
t("P3 authenticated puo' usare materiali_spazio e la segnalazione", (await puo("authenticated", "public.materiali_spazio()")) && (await puo("authenticated", "public.materiali_segnala_upload_fallito(text,text)")));
const rls = await q(`select relname, relrowsecurity from pg_class where relname in ('materiali_upload_falliti','materiali_pulizia_log')`);
t("P4 tabelle upload_falliti e pulizia_log: RLS attiva e nessun privilegio agli utenti", rls.every((r) => r.relrowsecurity) && !(await q(`select has_table_privilege('authenticated','public.materiali_upload_falliti','select') a, has_table_privilege('authenticated','public.materiali_pulizia_log','select') b`)).some((r) => r.a || r.b));
await come(A); for (let i = 0; i < 25; i++) await db.query(`select public.materiali_segnala_upload_fallito('upload','x')`); await torna();
t("P5 la segnalazione upload falliti e' limitata a 20 al minuto per utente", (await q(`select count(*)::int n from public.materiali_upload_falliti`))[0].n === 20);

const daServer = [...soloServer.filter((f) => !f.includes("controlla_spazio")), "public.materiali_ha_record(text)"];
const mancanti: string[] = []; for (const f of daServer) if (!(await puo("service_role", f))) mancanti.push(f);
t("P6 service_role (Edge Functions) puo' eseguire tutte le funzioni solo-server", mancanti.length === 0, mancanti.join(", "));
t("P7 anon e authenticated non eseguono materiali_ha_record", !(await puo("anon", "public.materiali_ha_record(text)")) && !(await puo("authenticated", "public.materiali_ha_record(text)")));
await db.exec("set role service_role");
const srTab = await err(`select 1 from public.materiali_materiali limit 1`);
const hr = (await q(`select public.materiali_ha_record('${A}/ref-materiale.pdf') m, public.materiali_ha_record('nessuno/x.pdf') n`))[0];
const srAltre = await err(`select public.materiali_spazio_di('${A}'), public.materiali_conteggio_oggetti(), (select count(*) from public.materiali_orfani(7)), public.materiali_pulizia_registra(gen_random_uuid(), 'prova', null, 0, 'ok', ''), public.materiali_segnala_upload_fallito_di(null, 'upload', 'x')`);
await db.exec("reset role");
t("P8 service_role non legge le tabelle ma ottiene la risposta giusta da materiali_ha_record", !!srTab && hr.m === true && hr.n === false, JSON.stringify(hr));
t("P9 service_role esegue davvero le altre funzioni server", srAltre === null, srAltre ?? "");
const idx = await q(`select tablename, count(*)::int n from pg_indexes where schemaname='public' and tablename in ('materiali_materiali','materiali_versioni') and indexdef like '%UNIQUE%(file_path)%' group by 1`);
t("P10 un solo indice unico su file_path per tabella (nessun duplicato dei vincoli esistenti)", idx.length === 2 && idx.every((r) => r.n === 1), JSON.stringify(idx));
await db.exec(`delete from public.materiali_upload_falliti where user_id is null`);

// ================= accesso ai file privati altrui (policy REALI lette dal remoto; funzione puo_vedere replicata dal remoto)
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; delete from public.materiali_materiali; select set_config('storage.allow_delete_query','false',false)`);
await ogg(A, "classeA.pdf", 1000); await ogg(A, "tutti.pdf", 1000);
await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ($1,'solo classe A','classe',$2,'a.pdf'), ($1,'istituto','istituto',$3,'t.pdf')`, [A, `${A}/classeA.pdf`, `${A}/tutti.pdf`]);
const leggi = async (uid: string) => { await come(uid); const n = (await q(`select name from storage.objects where bucket_id='materiali' order by name`)).map((r) => r.name.split("/")[1]); await torna(); return n; };
t("R1 il proprietario vede i propri file", (await leggi(A)).length === 2);
t("R2 un utente di un'altra sezione NON vede il file riservato alla classe A (vede solo quello d'istituto)", JSON.stringify(await leggi(B)) === JSON.stringify(["tutti.pdf"]));
t("R3 un utente della stessa sezione lo vede (comportamento voluto)", (await leggi(C)).length === 2);
t("R4 anonimo: nessun file", await (async () => { await db.exec("set role anon"); const e = await err(`select * from storage.objects`); await db.exec("reset role"); return !!e; })());
await come(B); const delAltrui = await q(`select count(*)::int n from storage.objects where name like '${A}/%'`); await torna();
t("R5 (verifica diretta) B non puo' scrivere nella cartella di A con l'upload diretto attuale", /row-level security/i.test(await (async () => { await come(B); const e = await err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${A}/intruso.pdf', '{"size":1}')`); await torna(); return e ?? ""; })()) && delAltrui[0].n === 1);

// versioni precedenti: stessa visibilita' del materiale
await ogg(A, "classeA-v0.pdf", 1000);
await db.query(`insert into public.materiali_versioni (materiale_id, versione, file_path) select id, 0, $1 from public.materiali_materiali where file_path = $2`, [`${A}/classeA-v0.pdf`, `${A}/classeA.pdf`]);
t("V1 il proprietario vede (quindi puo' scaricare e rimuovere) il file della versione precedente", (await leggi(A)).includes("classeA-v0.pdf"));
t("V2 la versione precedente NON e' leggibile da altri: ne' stessa classe ne' altre", !(await leggi(C)).includes("classeA-v0.pdf") && !(await leggi(B)).includes("classeA-v0.pdf"));
await come(A); await db.exec(`select set_config('storage.allow_delete_query','true',false)`); const dv = await q(`delete from storage.objects where name = '${A}/classeA-v0.pdf' returning name`); await db.exec(`select set_config('storage.allow_delete_query','false',false)`); await torna();
t("V3 il proprietario rimuove davvero il file della versione precedente", dv.length === 1);

// ================= proprieta': nessuno cancella o si appropria dei file altrui
await ogg(A, "classeA-v0.pdf", 1000); await ogg(A, "tutti-v0.pdf", 1000); await ogg(A, "orfano-di-A.pdf", 1000); await ogg(B, "mio-B.pdf", 1000); await ogg(B, "mio-B2.pdf", 1000);
await db.query(`insert into public.materiali_versioni (materiale_id, versione, file_path) select id, 0, $1 from public.materiali_materiali where file_path = $2`, [`${A}/tutti-v0.pdf`, `${A}/tutti.pdf`]);
await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ($1,'di B','istituto',$2,'b.pdf')`, [B, `${B}/mio-B.pdf`]);
const idB = (await q(`select id from public.materiali_materiali where titolo = 'di B'`))[0].id, idTutti = (await q(`select id from public.materiali_materiali where file_path = '${A}/tutti.pdf'`))[0].id;
const cancella = async (uid: string) => { await come(uid); await db.exec(`select set_config('storage.allow_delete_query','true',false)`); const n = (await q(`delete from storage.objects where name like '${A}/%' returning name`)).length; await db.exec(`select set_config('storage.allow_delete_query','false',false)`); await torna(); return n; };
t("X1 B (altra sezione) e C (stessa sezione) non cancellano NESSUN file di A, nemmeno condivisi o di versione", (await cancella(B)) === 0 && (await cancella(C)) === 0);
const diA = async (uid: string) => (await leggi(uid)).filter((n) => !n.startsWith("mio-B")).sort().join(",");
console.log("   file di A leggibili da B (altra sezione):", await diA(B)); console.log("   file di A leggibili da C (stessa sezione):", await diA(C));
t("X2 un file di A senza record non e' leggibile da altri", !(await leggi(B)).includes("orfano-di-A.pdf") && !(await leggi(C)).includes("orfano-di-A.pdf"));
const tenta = async (sql: string) => { await come(B); const e = await err(sql); await torna(); return e; };
t("X3 B non puo' creare versioni che puntano a file di A", !!(await tenta(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${idB}', 9, '${A}/orfano-di-A.pdf')`)));
t("X4 B non puo' creare un materiale (a nome proprio o di A) che punta a un file di A", !!(await tenta(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ('${B}','x','istituto','${A}/orfano-di-A.pdf','x')`)) && !!(await tenta(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ('${A}','x','istituto','${A}/orfano-di-A.pdf','x')`)));
t("X5 B non puo' sostituire il file di un materiale di A, ne' agganciare un file di A al proprio", !!(await tenta(`select public.materiali_nuova_versione('${idTutti}', '${B}/mio-B2.pdf', 'x', 'application/pdf', 1)`)) && !!(await tenta(`select public.materiali_nuova_versione('${idB}', '${A}/orfano-di-A.pdf', 'x', 'application/pdf', 1)`)));
t("X6 B non puo' cambiare file_path del proprio materiale verso un file di A", !!(await tenta(`update public.materiali_materiali set file_path = '${A}/orfano-di-A.pdf' where id = '${idB}'`)));
await db.query(`update public.materiali_materiali set nascosto = true where id = $1`, [idTutti]).catch(async () => { await db.exec(`set session_replication_role = replica`); await db.query(`update public.materiali_materiali set nascosto = true where id = $1`, [idTutti]); await db.exec(`set session_replication_role = origin`); });
t("X7 materiale nascosto: ne' file corrente ne' versioni leggibili dagli altri", !(await leggi(B)).some((n) => n.startsWith("tutti")) && !(await leggi(C)).some((n) => n.startsWith("tutti")));
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where name like '%mio-B%' or name like '%-v0.pdf' or name like '%orfano-di-A%'; select set_config('storage.allow_delete_query','false',false)`);
await db.exec(`delete from public.materiali_materiali where titolo = 'di B'`);
await db.exec(`set session_replication_role = replica; update public.materiali_materiali set nascosto = false; set session_replication_role = origin`);

// ================= versioni precedenti: solo autore e i due amministratori autorizzati (prove negative tra utenti distinti)
const [D, E, ADM1, ADM2, FALSO] = [ID(4), ID(5), ID(6), ID(7), ID(8)]; // D docente, E sospeso-admin, ADM1/ADM2 autorizzati, FALSO ruolo admin fuori lista
await db.exec(`insert into auth.users (id, email) values ('${D}','doc@lcavour.it'), ('${E}','e@lcavour.it'), ('${ADM1}','GMalberghina@lcavour.it'), ('${ADM2}','admin2@lcavour.it'), ('${FALSO}','falso@lcavour.it');
insert into core.profili (id, nome, cognome, sezione, ruolo) values ('${D}','Dario','Doc','A','docente'), ('${E}','Elio','Ex','A','studente'), ('${ADM1}','G','M',null,'admin'), ('${ADM2}','E','C',null,'admin'), ('${FALSO}','F','F','A','admin')`);
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; delete from public.materiali_materiali; select set_config('storage.allow_delete_query','false',false)`);
const mk = async (nome: string, vis: string) => {
  await ogg(A, `${nome}-v1.pdf`, 100); await ogg(A, `${nome}-v2.pdf`, 100);
  await come(A);
  await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ($1,$2,$3,$4,'f.pdf')`, [A, nome, vis, `${A}/${nome}-v1.pdf`]);
  const id = (await q(`select id from public.materiali_materiali where titolo = '${nome}'`))[0].id as string;
  await torna();
  await db.exec(`set session_replication_role = replica; insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${id}', 1, '${A}/${nome}-v1.pdf'); update public.materiali_materiali set file_path = '${A}/${nome}-v2.pdf', versione = 2 where id = '${id}'; set session_replication_role = origin`);
  return id;
};
const idI = await mk("istituto", "istituto"), idC = await mk("classe", "classe"), idN = await mk("nascosto", "istituto");
await db.exec(`set session_replication_role = replica; update public.materiali_materiali set nascosto = true where id = '${idN}'; set session_replication_role = origin`);
const file = async (uid: string) => (await leggi(uid)).sort().join(" ");
const righe = async (uid: string) => { await come(uid); const n = (await q(`select count(*)::int n from public.materiali_versioni`))[0].n as number; await torna(); return n; };
const TUTTI = "classe-v1.pdf classe-v2.pdf istituto-v1.pdf istituto-v2.pdf nascosto-v1.pdf nascosto-v2.pdf";
const attesi: [string, string, string][] = [
  ["autore", A, TUTTI], ["admin admin1", ADM1, TUTTI], ["admin admin2", ADM2, TUTTI],
  ["altra sezione", B, "istituto-v2.pdf"], ["stessa classe", C, "classe-v2.pdf istituto-v2.pdf"],
  ["docente", D, "classe-v2.pdf istituto-v2.pdf"], ["ruolo admin fuori lista", FALSO, "classe-v2.pdf istituto-v2.pdf"]];
for (const [chi, uid, atteso] of attesi) {
  const f = await file(uid); t(`N1 file leggibili (${chi}): esattamente gli attesi`, f === atteso, f);
  const n = await righe(uid), vuole = atteso === TUTTI ? 3 : 0;
  t(`N2 righe di materiali_versioni visibili (${chi}): ${vuole}`, n === vuole, String(n));
}
// accesso diretto per percorso esatto (e' il controllo che l'API Storage fa per download, info, createSignedUrl e copy)
for (const [chi, uid] of [["altra sezione", B], ["stessa classe", C], ["docente", D], ["admin fuori lista", FALSO]] as const) {
  await come(uid); const n = (await q(`select name from storage.objects where bucket_id='materiali' and name = any($1)`, [["istituto-v1.pdf", "classe-v1.pdf", "nascosto-v1.pdf"].map((x) => `${A}/${x}`)])).length; await torna();
  t(`N3 accesso diretto per percorso alle versioni precedenti (${chi}): zero righe`, n === 0, String(n));
}
await db.exec("set role anon"); const an1 = await err(`select * from storage.objects`), an2 = await q(`select * from public.materiali_versioni`).then((r) => r.length, () => 0); await db.exec("reset role");
t("N4 anonimo: nessun file e nessuna riga di versione", !!an1 && an2 === 0);
// amministratore sospeso o rimosso dalla lista: perde l'accesso alle versioni
await db.exec(`update core.profili set sospeso = true where id = '${ADM1}'`); const s1 = await file(ADM1);
await db.exec(`update core.admin_autorizzati set attivo = false where email = 'admin2@lcavour.it'`); const s2 = await file(ADM2);
t("N5 admin sospeso o disattivato dalla lista: nessuna versione precedente", !s1.includes("-v1") && !s2.includes("-v1"), `${s1} | ${s2}`);
await db.exec(`update core.profili set sospeso = false where id = '${ADM1}'; update core.admin_autorizzati set attivo = true`);
// cancellazione: nessuno oltre all'autore tocca gli oggetti, nemmeno gli admin
for (const [chi, uid] of [["altra sezione", B], ["stessa classe", C], ["docente", D], ["admin 1", ADM1], ["admin 2", ADM2], ["admin fuori lista", FALSO]] as const)
  t(`N6 ${chi} non cancella alcun oggetto di A`, (await cancella(uid)) === 0);
for (const [chi, uid] of [["stessa classe", C], ["docente", D], ["admin 1", ADM1]] as const) {
  await come(uid); const u = (await q(`update public.materiali_versioni set file_path = file_path returning id`)).length, d = (await q(`delete from public.materiali_versioni returning id`)).length;
  const i = await err(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${idI}', 9, '${A}/x.pdf')`);
  const up = (await q(`update storage.objects set name = name where name like '${A}/%' returning id`)).length; await torna();
  t(`N7 ${chi}: nessuna scrittura su versioni ne' spostamento di oggetti`, u === 0 && d === 0 && !!i && up === 0);
}
// il file di una versione non puo' tornare corrente (nemmeno per mano dell'autore)
await come(A);
const rip = await err(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ('${A}','ripubblicato','istituto','${A}/classe-v1.pdf','f.pdf')`);
const rip2 = await err(`select public.materiali_nuova_versione('${idC}', '${A}/istituto-v1.pdf', 'f.pdf', 'application/pdf', 0)`); await torna();
t("N8 un file di versione non puo' essere ricollegato come materiale o come nuova versione", /già collegato/.test(rip ?? "") && /permission denied/.test(rip2 ?? ""), `${rip} | ${rip2}`);
// riga di versione anomala che punta al file di un altro utente: l'autore del materiale non ottiene l'accesso
await ogg(B, "privato-B.pdf", 100);
await db.query(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ($1, 7, $2)`, [idI, `${B}/privato-B.pdf`]);
t("N9 una riga di versione che punta fuori dalla cartella dell'autore non concede lettura (ne' all'autore ne' all'admin)", !(await leggi(A)).includes("privato-B.pdf") && !(await leggi(ADM1)).includes("privato-B.pdf"));
await db.exec(`delete from public.materiali_versioni where versione = 7`);
// l'autore cancella davvero il proprio file di versione
await come(A); await db.exec(`select set_config('storage.allow_delete_query','true',false)`); const dA = await q(`delete from storage.objects where name = '${A}/istituto-v1.pdf' returning name`); await db.exec(`select set_config('storage.allow_delete_query','false',false)`); await torna();
t("N10 l'autore cancella il proprio file di versione", dA.length === 1);
// ripristino dello scenario precedente per le prove successive (027 e rollback)
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects; delete from public.materiali_materiali; select set_config('storage.allow_delete_query','false',false)`);
await ogg(A, "classeA.pdf", 1000); await ogg(A, "tutti.pdf", 1000);
await db.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome) values ($1,'solo classe A','classe',$2,'a.pdf'), ($1,'istituto','istituto',$3,'t.pdf')`, [A, `${A}/classeA.pdf`, `${A}/tutti.pdf`]);

// ================= versioning sospeso: tentativi di aggiramento (utenti, docente, admin, anonimo, service role)
await ogg(A, "nuovo-A.pdf", 100);
const idZ = (await q(`select id from public.materiali_materiali where file_path = '${A}/tutti.pdf'`))[0].id;
const foto = async () => JSON.stringify([await q(`select id, owner_id, file_path, versione from public.materiali_materiali order by file_path`), await q(`select * from public.materiali_versioni`)]);
const foto0 = await foto();
const chiama = `select public.materiali_nuova_versione('${idZ}', '${A}/nuovo-A.pdf', 'x.pdf', 'application/pdf', 1)`;
for (const [chi, uid] of [["autore", A], ["altra sezione", B], ["stessa classe", C], ["docente", D], ["admin 1", ADM1], ["admin 2", ADM2], ["admin fuori lista", FALSO]] as const) {
  await come(uid);
  const rpc = await err(chiama);
  const ins = await err(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${idZ}', 1, '${uid}/z.pdf')`);
  const upd = await q(`update public.materiali_materiali set file_path = '${A}/nuovo-A.pdf' where id = '${idZ}' returning id`).then((r) => r.length, () => 0);
  await db.query(`select set_config('cav.nuova_versione','1',false)`); // anche forzando il vecchio flag interno
  const upd2 = await q(`update public.materiali_materiali set file_path = '${A}/nuovo-A.pdf' where id = '${idZ}' returning id`).then((r) => r.length, () => 0);
  await db.query(`select set_config('cav.nuova_versione','',false)`);
  const mv = (await q(`update storage.objects set name = '${uid}/spostato.pdf' where name = '${A}/tutti.pdf' returning id`)).length;
  const sovr = (await q(`update storage.objects set metadata = '{"size":1}' where name = '${A}/tutti.pdf' returning id`)).length;
  await torna();
  t(`Z1 ${chi}: RPC, insert versione, cambio percorso (anche col flag), move e sovrascrittura tutti bloccati`, /permission denied/.test(rpc ?? "") && !!ins && upd === 0 && upd2 === 0 && mv === 0 && sovr === 0, JSON.stringify({ rpc, upd, upd2, mv, sovr }));
}
await db.exec("set role anon"); const za = [await err(chiama), await err(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${idZ}', 1, 'x/z.pdf')`), await err(`update public.materiali_materiali set file_path = 'x' where id = '${idZ}'`), await err(`insert into storage.objects (bucket_id, name) values ('materiali', '${A}/anon.pdf')`)]; await db.exec("reset role");
t("Z2 anonimo: RPC, insert, cambio percorso e upload rifiutati", za.every((x) => !!x), JSON.stringify(za));
await db.exec("set role service_role"); const zs = [await err(chiama), await err(`insert into public.materiali_versioni (materiale_id, versione, file_path) values ('${idZ}', 1, 'x/z.pdf')`)]; await db.exec("reset role");
t("Z3 service_role (Edge Functions): ne' RPC ne' insert di versioni", zs.every((x) => /permission denied/.test(x ?? "")), JSON.stringify(zs));
t("Z4 dopo tutti i tentativi: materiali e versioni identici", (await foto()) === foto0);
// l'autore puo' solo cancellare e ricaricare i PROPRI oggetti: nessuna versione nasce
await come(A); await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where name = '${A}/nuovo-A.pdf'; select set_config('storage.allow_delete_query','false',false)`); const re = await err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali','${A}/nuovo-A.pdf','{"size":5}')`); await torna();
t("Z5 cancella e ricarica sullo stesso percorso (proprio): nessuna versione creata", re === null && (await foto()) === foto0);

// ================= 027: chiusura upload diretto
t("U1 PRIMA della 027 un utente autenticato puo' ancora caricare direttamente nella propria cartella", await (async () => { await come(A); const e = await err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${A}/diretto.exe', '{"size":10}')`); await torna(); return e === null; })());
const e27 = await errx(SQL("027_chiudi_upload_diretto.sql")); t("U2 la 027 si applica", e27 === null, e27 ?? "");
t("U3 DOPO la 027 l'upload diretto da utente autenticato e' rifiutato dalla RLS", /row-level security/i.test(await (async () => { await come(A); const e = await err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${A}/diretto2.exe', '{"size":10}')`); await torna(); return e ?? ""; })()));
t("U4 service_role (la Edge Function) puo' ancora scrivere, con le quote applicate", await (async () => { await db.exec("set role service_role"); const e = await err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${A}/da-funzione.pdf', '{"size":10}')`); const e2 = await err(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${A}/troppo.pdf', '{"size":${6 * MB}}')`); await db.exec("reset role"); return e === null && /53100|troppo grande/i.test(e2 ?? ""); })());
await db.exec(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where name like '%diretto%'; select set_config('storage.allow_delete_query','false',false)`);

// ================= rollback
const er = await errx(SQL("026_rollback.sql")); t("B1 il rollback si applica senza errori", er === null, er ?? "");
t("B2 dopo il rollback tornano il bucket senza filtro MIME e il tetto 350 MB della 025", (await q(`select allowed_mime_types is null a from storage.buckets where id='materiali'`))[0].a === true && /350/.test((await q(`select pg_get_functiondef('public.materiali_controlla_spazio()'::regprocedure) d`))[0].d));
t("B3 dopo il rollback le funzioni nuove non esistono piu'", (await q(`select count(*)::int n from pg_proc where proname in ('materiali_nuova_versione','materiali_orfani','admin_center_storage','materiali_spazio_di')`))[0].n === 0);
t("B4 dopo il rollback i dati dei materiali sono intatti", (await q(`select count(*)::int n from public.materiali_materiali`))[0].n === 2);

const er2 = await errx(SQL("026_rollback.sql")); t("B5 il rollback e' rieseguibile senza errori", er2 === null, er2 ?? "");
const REMOTO: Record<string, string> = { materiali_aggiornamento: "c779fa2d5effcff30379ac0e8d68eaf2", materiali_controlla_spazio: "1240a5869cccbcfbf35d237594e5f157", materiali_elimina_file: "d4327c769f0e08174d3b279584dc03f4", materiali_limiti: "e707c6d478f90cdf1fe488bd4ed614a0", materiali_spazio: "0da156581a5fc6f333b3eaa5f6af9d63" };
const dopo = await q(`select proname, md5(replace(prosrc, chr(13), '')) h from pg_proc where pronamespace='public'::regnamespace and proname in ('${Object.keys(REMOTO).join("','")}')`);
const diversi = dopo.filter((r) => REMOTO[r.proname] !== r.h).map((r) => r.proname);
t("B6 dopo il rollback i corpi delle 5 funzioni sono identici (md5) a quelli letti dal remoto il 07/12/2026", dopo.length === 5 && diversi.length === 0, diversi.join(", "));
t("B8 dopo il rollback la policy di lettura torna a guardare solo materiali_materiali", !/materiali_versioni/.test((await q(`select qual from pg_policies where schemaname='storage' and policyname='materiali_file_leggi'`))[0].qual));
t("B9 dopo il rollback la policy delle righe di versione torna quella del remoto", /materiali_puo_vedere/.test((await q(`select qual from pg_policies where policyname='mat_versioni_lettura'`))[0].qual));
t("B7 dopo il rollback restano i vincoli UNIQUE originali su file_path", (await q(`select count(*)::int n from pg_constraint where conname in ('materiali_materiali_file_path_key','materiali_versioni_file_path_key')`))[0].n === 2);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
