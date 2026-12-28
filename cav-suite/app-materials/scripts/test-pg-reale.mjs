// TEST CONCORRENZA SU POSTGRESQL REALE (multi-connessione), isolato in locale: nessun progetto Supabase, nessuna rete.
// Serve embedded-postgres + pg, NON in package.json: `npm i embedded-postgres pg` in una cartella a parte e
//   PG_DIR=<quella cartella> node scripts/test-pg-reale.mjs     (dalla cartella app-materials)
// Riusa lo schema simulato di test-sql.mts e le migrazioni REALI 025/026/027/rollback.
import { createRequire } from "node:module";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
const req = createRequire(join(process.env.PG_DIR, "x.js"));
const EmbeddedPostgres = req("embedded-postgres").default ?? req("embedded-postgres");
const pg = req("pg");
const SQL = (f) => readFileSync(`../proposte-sessioni/${f}`, "utf8");
const ID = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const [A, B, C] = [ID(1), ID(2), ID(3)];
const MB = 1024 * 1024;
let ok = 0, ko = 0;
const t = (n, c, x = "") => { c ? ok++ : ko++; console.log((c ? "PASS " : "FAIL ") + n + (x ? " — " + x : "")); };
// schema simulato preso dal test PGlite
const src = readFileSync("scripts/test-sql.mts", "utf8");
const i0 = src.indexOf("await db.exec(`\ncreate role anon"), i1 = src.indexOf("`);", i0);
const schema = new Function("A", "B", "C", "return `" + src.slice(i0 + "await db.exec(`".length, i1) + "`")(A, B, C);

const dir = join(process.env.PG_DIR, "dati-pg"); rmSync(dir, { recursive: true, force: true });
const server = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "pw", port: 54329, persistent: false });
await server.initialise(); await server.start(); await server.createDatabase("t");
const conn = async () => { const c = new pg.Client({ host: "127.0.0.1", port: 54329, user: "postgres", password: "pw", database: "t" }); await c.connect(); return c; };
const admin = await conn();
try {
  const ver = (await admin.query("select version() v")).rows[0].v; console.log("PostgreSQL reale:", ver.slice(0, 40));
  // ordine reale: schema precedente -> 025 -> 026 (due volte) -> 027 -> rollback 026
  await admin.query(schema); await admin.query(SQL("025_limiti_spazio_materiali.sql"));
  const dati0 = async () => (await admin.query(`select (select count(*) from public.materiali_materiali)::int m, (select count(*) from public.materiali_versioni)::int v, (select count(*) from storage.objects)::int o`)).rows[0];
  await admin.query(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', '${A}/pre.pdf', '{"size":1000,"mimetype":"application/pdf"}')`);
  await admin.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome, dimensione, mime) values ('${A}','Preesistente','istituto','${A}/pre.pdf','pre.pdf',1000,'application/pdf')`).catch((e) => console.log("nota insert preesistente:", e.message));
  const prima = await dati0();
  let e = null; try { await admin.query(SQL("026_materials_quote_orfani_storage_admin.sql")); } catch (x) { e = x.message; } t("D1 026 applicata su PostgreSQL reale dopo la 025", e === null, e ?? "");
  e = null; try { await admin.query(SQL("026_materials_quote_orfani_storage_admin.sql")); } catch (x) { e = x.message; } t("D2 026 idempotente", e === null, e ?? "");
  const dopo = await dati0(); t("D3 dati preesistenti invariati dopo la 026", JSON.stringify(prima) === JSON.stringify(dopo), JSON.stringify(prima) + " -> " + JSON.stringify(dopo));

  // ---- concorrenza: quota personale 15 MB, 10 upload da 3 MB in parallelo dallo stesso utente
  const N = 10, conns = await Promise.all(Array.from({ length: N }, conn));
  await admin.query(`select set_config('storage.allow_delete_query','true',false); delete from storage.objects where bucket_id='materiali'; select set_config('storage.allow_delete_query','false',false)`).catch(() => admin.query(`set storage.allow_delete_query='true'`).then(() => admin.query(`delete from storage.objects`)));
  const ins = (c, uid, nome, size) => c.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ('materiali', $1, $2, $3)`, [`${uid}/${nome}`, uid, JSON.stringify({ size, mimetype: "application/pdf" })]).then(() => true, (x) => x.code === "53100" ? false : Promise.reject(x));
  let res = await Promise.all(conns.map((c, i) => ins(c, A, `par${i}.pdf`, 3 * MB)));
  let usato = Number((await admin.query(`select coalesce(sum((metadata->>'size')::bigint),0) s from storage.objects where bucket_id='materiali' and name like '${A}/%'`)).rows[0].s);
  t("D4 10 upload simultanei da 3 MB dello stesso utente: ne passano esattamente 5 (15 MB), mai di piu'", res.filter(Boolean).length === 5 && usato === 15 * MB, `passati=${res.filter(Boolean).length}, usato=${usato / MB} MB`);

  // ---- concorrenza: tetto globale 800 MB; si riempie con 795 MB intestati ad altri utenti (intestazioni fittizie nel database)
  await admin.query(`set storage.allow_delete_query='true'`); await admin.query(`delete from storage.objects`); await admin.query(`set storage.allow_delete_query='false'`);
  for (let i = 0; i < 53; i++) await admin.query(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', $1, '{"size":${5 * MB},"mimetype":"application/pdf"}')`, [`${ID(100 + Math.floor(i / 3))}/f${i}.pdf`]).catch((x) => { throw x; }); // 265 MB
  // riempimento in blocchi (la quota personale e' 15 MB: servono molti utenti fittizi)
  for (let i = 53; i < 159; i++) await admin.query(`insert into storage.objects (bucket_id, name, metadata) values ('materiali', $1, '{"size":${5 * MB},"mimetype":"application/pdf"}')`, [`${ID(100 + Math.floor(i / 3))}/f${i}.pdf`]); // 795 MB totali
  const tot = Number((await admin.query(`select sum((metadata->>'size')::bigint) s from storage.objects where bucket_id='materiali'`)).rows[0].s);
  res = await Promise.all(conns.slice(0, 3).map((c, i) => ins(c, [A, B, C][i], "gara.pdf", 4 * MB)));
  const tot2 = Number((await admin.query(`select sum((metadata->>'size')::bigint) s from storage.objects where bucket_id='materiali'`)).rows[0].s);
  t("D5 tetto globale 800 MB: 795 MB + 3 upload simultanei da 4 MB -> ne passa 1 (non 3), totale <= 800 MB", res.filter(Boolean).length === 1 && tot2 <= 800 * MB, `partenza=${tot / MB} MB, passati=${res.filter(Boolean).length}, totale=${tot2 / MB} MB`);
  await admin.query(`set storage.allow_delete_query='true'`); await admin.query(`delete from storage.objects`); await admin.query(`set storage.allow_delete_query='false'`);

  // ---- versioning sospeso: su connessioni reali nessuno crea versioni
  const as = async (c, uid) => { await c.query(`select set_config('request.jwt.claim.sub','${uid}',false)`); await c.query(`set role authenticated`); };
  await admin.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ('materiali','${A}/base.pdf','${A}','{"size":1000,"mimetype":"application/pdf"}'),('materiali','${A}/n1.pdf','${A}','{"size":2000,"mimetype":"application/pdf"}')`);
  const idM = (await admin.query(`insert into public.materiali_materiali (owner_id, titolo, visibilita, file_path, file_nome, dimensione, mime) values ('${A}','Conc','istituto','${A}/base.pdf','b.pdf',1000,'application/pdf') returning id`)).rows[0].id;
  await as(conns[0], A); await as(conns[1], A); await as(conns[2], B);
  const rr = await Promise.all(conns.slice(0, 3).map((c) => c.query(`select public.materiali_nuova_versione($1,$2,'n1.pdf','application/pdf',0)`, [idM, `${A}/n1.pdf`]).then(() => "ACCETTATA", (x) => x.code)));
  t("D6 chiamate simultanee a materiali_nuova_versione (autore e altro utente): tutte negate", rr.every((x) => x === "42501"), rr.join(","));
  const up = await conns[0].query(`select set_config('cav.nuova_versione','1',false)`).then(() => conns[0].query(`update public.materiali_materiali set file_path=$1 where id=$2`, [`${A}/n1.pdf`, idM])).then(() => "ACCETTATO", (x) => x.message);
  t("D7 cambio di file_path vietato anche forzando il flag interno", /non si può sostituire/.test(up), up);
  const nv = (await admin.query(`select (select count(*)::int from public.materiali_versioni) v, file_path from public.materiali_materiali where id=$1`, [idM])).rows[0];
  t("D8 nessuna versione creata, percorso invariato", nv.v === 0 && nv.file_path === `${A}/base.pdf`, JSON.stringify(nv));
  // upload diretto prima/dopo la 027
  const direct = async (uid, nome) => { const c = conns[3]; await c.query(`reset role`); await c.query(`select set_config('request.jwt.claim.sub','${uid}',false)`); await c.query(`set role authenticated`); return c.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ('materiali',$1,$2,'{"size":10,"mimetype":"application/pdf"}')`, [`${uid}/${nome}`, uid]).then(() => "ok", (x) => x.message); };
  t("D9 PRIMA della 027: l'upload diretto autenticato e' possibile (stato attuale remoto)", (await direct(B, "d1.pdf")) === "ok");
  e = null; try { await admin.query(SQL("027_chiudi_upload_diretto.sql")); } catch (x) { e = x.message; } t("D10 027 applicata", e === null, e ?? "");
  const d2 = await direct(B, "d2.pdf"); t("D11 DOPO la 027: upload diretto rifiutato dalla RLS", /row-level security/.test(d2), d2);
  await conns[3].query(`reset role`); const sr = await conns[3].query(`set role service_role`).then(() => conns[3].query(`insert into storage.objects (bucket_id, name, metadata) values ('materiali','${B}/sr.pdf','{"size":10,"mimetype":"application/pdf"}')`)).then(() => "ok", (x) => x.message); await conns[3].query("reset role");
  t("D12 DOPO la 027: service_role (Edge Function) scrive ancora", sr === "ok", sr);
  const pol = (await admin.query(`select policyname, cmd from pg_policies where schemaname='storage' and tablename='objects' order by 1`)).rows; console.log("   policy storage.objects dopo 027:", pol.map((p) => p.policyname + "/" + p.cmd).join(", "));
  t("D13 dopo la 027 nessuna policy di INSERT per authenticated su storage.objects", !pol.some((p) => p.cmd === "INSERT" || p.cmd === "ALL"));
  // rollback
  for (const c of conns) await c.query("reset role");
  const pre = await dati0();
  e = null; try { await admin.query(SQL("026_rollback.sql")); } catch (x) { e = x.message; } t("D14 rollback 026 applicato su PostgreSQL reale", e === null, e ?? "");
  const post = await dati0(); t("D15 il rollback non altera ne' elimina i dati (materiali, versioni, oggetti)", JSON.stringify(pre) === JSON.stringify(post), JSON.stringify(pre) + " -> " + JSON.stringify(post));
  const nf = Number((await admin.query(`select count(*) n from pg_proc where proname in ('materiali_nuova_versione','materiali_orfani','materiali_spazio_di')`)).rows[0].n);
  const ctl = (await admin.query(`select prosrc from pg_proc where proname='materiali_controlla_spazio'`)).rows[0]?.prosrc ?? "";
  t("D16 dopo il rollback le funzioni 026 non esistono piu' e il trigger di quota torna alla versione 025 (tetto 350 MB, non 800)", nf === 0 && /350/.test(ctl) && !/800 \* 1024/.test(ctl), `rimaste=${nf}`);
  for (const c of conns) await c.end();
} finally { await admin.end(); await server.stop(); rmSync(dir, { recursive: true, force: true }); }
console.log(`\nRISULTATO: ${ok} superati, ${ko} falliti`); process.exit(ko ? 1 : 0);
