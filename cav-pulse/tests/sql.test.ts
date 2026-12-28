import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

/** Verifica reale della migrazione su PostgreSQL locale (WASM). Nessun database remoto coinvolto. */
let db: PGlite;
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", M = "00000000-0000-0000-0000-0000000000a1", R = "00000000-0000-0000-0000-0000000000a2";

async function as(uid: string, sql: string, params: unknown[] = [], aal = "aal2") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${uid}',false); select set_config('request.jwt.claims', '{"aal":"${aal}"}', false); set role authenticated;`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
const fails = async (p: Promise<unknown>) => p.then(() => false, () => true);
const rep = (v: "standard" | "riservata", t: string) => `select pulse.create_report('${t}','${"x".repeat(40)}','ambienti','centrale','Aule','${v}') as id`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid(), auth.jwt() to authenticated;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid());
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert on storage.objects to authenticated; grant execute on function storage.foldername to authenticated;
  `);
  await db.exec(readFileSync("supabase/migrations/0001_pulse_schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0002_pulse_operations.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0003_pulse_hardening.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0004_pulse_remaining_operations.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0006_report_image_review.sql", "utf8"));
  await db.exec(`
    insert into auth.users values ('${A}'),('${B}'),('${M}'),('${R}');
    insert into pulse.profiles(id,alias,role) values ('${A}','Alias A','studente'),('${B}','Alias B','studente'),('${M}','Moderazione','moderatore'),('${R}','Referente','referente');
  `);
});

describe("migrazione SQL e RLS", () => {
  it("lo studente inserisce solo come sé stesso e in revisione", async () => {
    expect((await as(A, rep("standard", "Titolo valido uno"))).rows.length).toBe(1);
    // dopo 0003 non esiste più alcun INSERT diretto: né come altri, né con stato "pubblicata"
    expect(await fails(as(A, `insert into pulse.reports(author_id,title,description,category,sede,topic,status) values ('${A}','Titolo già pubblicato','${"x".repeat(40)}','ambienti','centrale','Aule','pubblicata')`))).toBe(true);
    expect(((await as(A, "select status from pulse.reports limit 1")).rows[0] as { status: string }).status).toBe("in_revisione");
  });
  it("un altro studente non vede le segnalazioni non pubbliche né le riservate", async () => {
    await as(A, rep("riservata", "Riservata di prova uno"));
    expect((await as(B, "select id from pulse.reports")).rows.length).toBe(0);
    expect((await as(A, "select id from pulse.reports")).rows.length).toBe(2);
    expect((await as(M, "select id from pulse.reports")).rows.length).toBe(2);
  });
  it("la vista pubblica non espone author_id e mostra solo le standard approvate", async () => {
    const cols = (await as(B, "select * from pulse.reports_public")).fields.map((f) => f.name);
    expect(cols).not.toContain("author_id");
    const id = (await as(M, "select id from pulse.reports where visibility='standard' limit 1")).rows[0] as { id: string };
    await as(M, "select pulse.moderate_report($1,'approva','contenuto corretto e pertinente')", [id.id]);
    expect((await as(B, "select id from pulse.reports_public")).rows.length).toBe(1);
  });
  it("una riservata non può mai essere pubblicata", async () => {
    const r = (await as(M, "select id from pulse.reports where visibility='riservata' limit 1")).rows[0] as { id: string };
    await as(M, "select pulse.moderate_report($1,'approva','presa in carico della riservata')", [r.id]);
    expect(((await as(M, "select status from pulse.reports where id=$1", [r.id])).rows[0] as { status: string }).status).toBe("presa_in_carico");
    expect((await as(B, "select id from pulse.reports_public")).rows.length).toBe(1);
    expect(await fails(db.exec(`update pulse.reports set status='pubblicata' where id='${r.id}'`))).toBe(true);
  });
  it("lo studente non può moderare né aggiornare direttamente", async () => {
    const id = (await as(A, "select id from pulse.reports limit 1")).rows[0] as { id: string };
    expect(await fails(as(A, "select pulse.moderate_report($1,'approva','tentativo non consentito')", [id.id]))).toBe(true);
    expect(await fails(as(A, "update pulse.reports set status='pubblicata'"))).toBe(true);
    expect(await fails(as(A, "update pulse.profiles set role='admin'"))).toBe(true);
  });
  it("sostegno: uno solo, revocabile, non sulla propria proposta, conteggio verificato", async () => {
    const ins = await as(A, `select pulse.create_proposal_draft('Proposta di prova uno','${"p".repeat(40)}','${"s".repeat(40)}','${"b".repeat(20)}','','${"d".repeat(20)}','collettiva','ambienti','centrale','Aule',null,false,'{}') as id`);
    const pid = (ins.rows[0] as { id: string }).id;
    await as(A, "select pulse.change_proposal_status($1,'raccolta_sostegno','invio della bozza alla moderazione')", [pid]);
    expect(await fails(as(B, "select pulse.toggle_support($1)", [pid]))).toBe(true); // non ancora approvata dalla moderazione
    await db.exec(`update pulse.proposals set moderation='approvata' where id='${pid}'`);
    expect((await as(B, "select pulse.toggle_support($1) as v", [pid])).rows[0]).toMatchObject({ v: true });
    expect((await as(B, "select pulse.support_count($1) as n", [pid])).rows[0]).toMatchObject({ n: 1 });
    expect((await as(B, "select pulse.toggle_support($1) as v", [pid])).rows[0]).toMatchObject({ v: false });
    expect(await fails(as(A, "select pulse.toggle_support($1)", [pid]))).toBe(true);
    expect(await fails(db.exec(`insert into pulse.proposal_support values ('${pid}','${B}'),('${pid}','${B}')`))).toBe(true);
    await db.exec(`delete from pulse.proposal_support`);
    expect((await as(B, "select count(*)::int n from pulse.proposal_support")).rows[0]).toMatchObject({ n: 0 }); // nessuno vede i sostegni altrui
  });
  it("le transizioni di stato rispettano ruoli e motivazione, e vengono registrate", async () => {
    const pid = ((await as(A, "select id from pulse.proposals limit 1")).rows[0] as { id: string }).id;
    expect(await fails(as(A, "select pulse.change_proposal_status($1,'approvata','salto di stato non lecito')", [pid]))).toBe(true);
    expect(await fails(as(M, "select pulse.change_proposal_status($1,'attesa_valutazione','breve')", [pid]))).toBe(true);
    await as(M, "select pulse.change_proposal_status($1,'attesa_valutazione','sostegno sufficiente per procedere')", [pid]);
    expect(await fails(as(M, "select pulse.change_proposal_status($1,'trasferita_referente','manca il referente')", [pid]))).toBe(true);
    await db.exec(`update pulse.proposals set referent_id='${R}' where id='${pid}'`);
    await as(M, "select pulse.change_proposal_status($1,'trasferita_referente','trasferita al referente indicato')", [pid]);
    await as(R, "select pulse.change_proposal_status($1,'in_valutazione','presa in carico per la valutazione')", [pid]);
    expect(await fails(as(M, "select pulse.change_proposal_status($1,'approvata','il moderatore non approva')", [pid]))).toBe(true);
    const h = await db.query("select count(*)::int n from pulse.status_history where target_id=$1", [pid]);
    expect(h.rows[0]).toMatchObject({ n: 4 });
  });
  it("il registro è visibile solo all'admin e non modificabile", async () => {
    expect((await as(A, "select * from pulse.audit_logs")).rows.length).toBe(0);
    expect(await fails(db.exec("update pulse.audit_logs set action='x'"))).toBe(true);
    expect(await fails(db.exec("delete from pulse.audit_logs"))).toBe(true);
  });
  it("RLS attiva su tutte le tabelle dello schema", async () => {
    const r = await db.query("select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='pulse' and c.relkind='r' and not c.relrowsecurity");
    expect(r.rows).toEqual([]);
  });
  it("raggruppa senza cancellare gli originali e solo la moderazione può farlo", async () => {
    await db.exec(`insert into pulse.reports(author_id,title,description,category,sede,topic,status) values ('${B}','Segnalazione per gruppo','${"y".repeat(40)}','ambienti','centrale','Aule','pubblicata')`);
    const pub = (await db.query("select id from pulse.reports where visibility='standard' and status='pubblicata' and group_id is null limit 2")).rows.map((r) => (r as { id: string }).id);
    expect(pub.length).toBe(2);
    const args = ["Gruppo di prova", "z".repeat(40), "ambienti", "centrale", "Aule", pub];
    expect(await fails(as(A, "select pulse.create_group($1,$2,$3,$4,$5,$6)", args))).toBe(true);
    const g = await as(M, "select pulse.create_group($1,$2,$3,$4,$5,$6) as id", args);
    expect((g.rows[0] as { id: string }).id).toBeTruthy();
    await as(M, "select pulse.unlink_report($1,$2)", [pub[0], "non è lo stesso problema"]);
    expect((await db.query("select count(*)::int n from pulse.reports where id = $1", [pub[0]])).rows[0]).toMatchObject({ n: 1 });
  });
  it("nessuno cambia il proprio ruolo; solo l'admin cambia i ruoli", async () => {
    const AD = "00000000-0000-0000-0000-0000000000a3";
    await db.exec(`insert into auth.users values ('${AD}'); insert into pulse.profiles(id,alias,role) values ('${AD}','Admin','admin')`);
    expect(await fails(as(M, "select pulse.set_role($1,'admin',$2)", [B, "tentativo non consentito"]))).toBe(true);
    expect(await fails(as(AD, "select pulse.set_role($1,'admin',$2)", [AD, "auto promozione non lecita"]))).toBe(true);
    await as(AD, "select pulse.set_role($1,'moderatore',$2)", [B, "promozione di prova"]);
    expect((await db.query("select role::text r from pulse.profiles where id=$1", [B])).rows[0]).toMatchObject({ r: "moderatore" });
    await db.exec(`update pulse.profiles set role='studente' where id='${B}'`);
  });
  it("cancellazione account: riservate eliminate e nessun accesso dopo", async () => {
    await as(A, "select pulse.delete_my_account()");
    expect((await db.query(`select count(*)::int n from pulse.reports where author_id = '${A}'`)).rows[0]).toMatchObject({ n: 0 });
    expect(await fails(as(A, "select pulse.toggle_support(gen_random_uuid())"))).toBe(true);
  });
  it("funzioni interne non eseguibili dai client", async () => {
    expect(await fails(as(B, "select pulse.rate_check('x', 1, interval '1 minute')"))).toBe(true);
    expect(await fails(as(B, "select pulse.audit('x','y','z')"))).toBe(true);
  });
  it("limiti di frequenza agganciati alla creazione: la 6ª segnalazione del giorno è rifiutata", async () => {
    // B parte da zero; il limite è 5 al giorno
    for (let i = 0; i < 5; i++) await as(B, `select pulse.create_report('Segnalazione limite numero ${i}','${"w".repeat(40)}','ambienti','centrale','Aule','standard')`);
    expect(await fails(as(B, "select pulse.create_report('Segnalazione limite numero 99','" + "w".repeat(40) + "','ambienti','centrale','Aule','standard')"))).toBe(true);
    expect(await fails(as(B, "select pulse.create_report('Segnalazione limite numero 0','" + "w".repeat(40) + "','ambienti','centrale','Aule','standard')"))).toBe(true); // duplicato
  });
  it("controlli sul testo anche nel database: email, link, telefono, persone", async () => {
    const call = (d: string, v = "standard") => as(M, `select pulse.text_safe('${d}', ${v === "standard"})`);
    for (const d of ["scrivimi a mario.rossi@example.com per sapere", "vai su https://esempio.it per i dettagli", "chiamami al 333 123 4567 domani", "il prof. Bianchi lascia aperta la finestra"]) expect(await fails(call(d)), d).toBe(true);
    expect(await fails(call("il bagno accessibile al primo piano è chiuso"))).toBe(false);
    expect(await fails(call("il prof. Bianchi lascia aperta", "riservata"))).toBe(false);
  });
  it("Storage privato: bucket non pubblico, upload solo nella propria cartella, lettura solo del proprietario e della moderazione", async () => {
    expect((await db.query("select public from storage.buckets where id='pulse-images'")).rows[0]).toMatchObject({ public: false });
    await as(M, "select 1"); // M è moderatore: non può caricare
    expect(await fails(as(B, `insert into storage.objects(bucket_id,name) values ('pulse-images','${A}/x.jpg')`))).toBe(true);
    await as(B, `insert into storage.objects(bucket_id,name) values ('pulse-images','${B}/x.jpg')`);
    expect((await as(A, "select name from storage.objects")).rows.length).toBe(0);
    expect((await as(B, "select name from storage.objects")).rows.length).toBe(1);
    expect((await as(M, "select name from storage.objects")).rows.length).toBe(1);
    expect(await fails(as(M, `insert into storage.objects(bucket_id,name) values ('pulse-images','${M}/y.jpg')`))).toBe(true);
  });
  it("verifica in due passaggi: moderatori e admin senza aal2 non hanno alcun privilegio", async () => {
    expect(await fails(as(M, "select pulse.moderate_report(gen_random_uuid(),'approva','motivazione valida lunga')", [], "aal1"))).toBe(true);
    expect((await as(M, "select count(*)::int n from pulse.reports", [], "aal1")).rows[0]).toMatchObject({ n: 0 });
    expect((await as(M, "select count(*)::int n from pulse.reports", [], "aal2")).rows[0]).not.toMatchObject({ n: 0 });
    expect(await fails(as(M, "select pulse.assign_referent(gen_random_uuid(), gen_random_uuid())", [], "aal1"))).toBe(true);
    // gli studenti non sono toccati dalla regola
    expect(await fails(as(B, "select count(*) from pulse.reports", [], "aal1"))).toBe(false);
  });
  it("conservazione: elimina scaduti (anche i file) e il registro vecchio, solo tramite la funzione", async () => {
    await db.exec(`insert into pulse.reports(author_id,title,description,category,sede,topic,status,updated_at) values ('${B}','Segnalazione scaduta uno','${"q".repeat(40)}','ambienti','centrale','Aule','respinta', now() - interval '100 days')`);
    const rid = ((await db.query("select id from pulse.reports where title='Segnalazione scaduta uno'")).rows[0] as { id: string }).id;
    await db.exec(`insert into storage.objects(bucket_id,name) values ('pulse-images','${B}/old.jpg'); insert into pulse.report_images(report_id,owner_id,storage_path,mime,bytes) values ('${rid}','${B}','${B}/old.jpg','image/jpeg',100)`);
    await db.exec("alter table pulse.audit_logs disable trigger audit_no_change; insert into pulse.audit_logs(action,created_at) values ('vecchio', now() - interval '400 days'); alter table pulse.audit_logs enable trigger audit_no_change;");
    expect(await fails(as(B, "select pulse.purge_retention()"))).toBe(true); // i client non possono avviarla
    expect(await fails(db.exec("delete from pulse.audit_logs"))).toBe(true); // resta append-only
    await db.exec("select pulse.purge_retention()");
    expect((await db.query("select count(*)::int n from pulse.reports where id=$1", [rid])).rows[0]).toMatchObject({ n: 0 });
    expect((await db.query("select count(*)::int n from storage.objects where name like '%old.jpg'")).rows[0]).toMatchObject({ n: 0 });
    expect((await db.query("select count(*)::int n from pulse.audit_logs where action='vecchio'")).rows[0]).toMatchObject({ n: 0 });
  });
});

describe("0004 · operazioni rimaste", () => {
  const AD2 = "00000000-0000-0000-0000-0000000000d4";
  // utenti propri del blocco: i test precedenti hanno cancellato A e consumato i limiti giornalieri di B
  const A = "00000000-0000-0000-0000-0000000000e1", B = "00000000-0000-0000-0000-0000000000e2";
  beforeAll(async () => { await db.exec(`insert into auth.users values ('${A}'),('${B}'); insert into pulse.profiles(id,alias,role) values ('${A}','Alias E1','studente'),('${B}','Alias E2','studente')`); });
  const good = (t: string) => ({ t, p: "p".repeat(40), s: "s".repeat(40), b: "b".repeat(20), d: "d".repeat(15) });
  it("bozza → modifica → invio; testo con dati personali rifiutato; solo l'autore e solo in bozza", async () => {
    const g = good("Bozza per prova uno");
    const id = ((await as(A, "select pulse.create_proposal_draft($1,$2,$3,$4,'',$5,'individuale','ambienti','centrale','Aule',null,false,'{}') as id", [g.t, g.p, g.s, g.b, g.d])).rows[0] as { id: string }).id;
    const upd = (who: string, sol: string) => as(who, "select pulse.update_proposal_draft($1,$2,$3,$4,$5,'',$6,'individuale','ambienti','centrale','Aule',false,'{}')", [id, g.t, g.p, sol, g.b, g.d]);
    await upd(A, "nuova soluzione " + "s".repeat(30));
    expect(await fails(upd(A, "scrivi a mario@scuola.it " + "s".repeat(30)))).toBe(true);
    expect(await fails(upd(B, "tentativo altrui " + "s".repeat(30)))).toBe(true);
    expect(await fails(as(B, "select pulse.submit_proposal($1)", [id]))).toBe(true);
    await as(A, "select pulse.submit_proposal($1)", [id]);
    expect(((await as(M, "select status, moderation from pulse.proposals where id=$1", [id])).rows[0] as { status: string; moderation: string })).toMatchObject({ status: "raccolta_sostegno", moderation: "in_revisione" });
    expect(await fails(upd(A, "dopo l'invio " + "s".repeat(30)))).toBe(true);
  });
  it("ritiro della segnalazione: solo l'autore", async () => {
    const id = ((await as(A, rep("standard", "Da ritirare per prova"))).rows[0] as { id: string }).id;
    expect(await fails(as(B, "select pulse.withdraw_report($1)", [id]))).toBe(true);
    await as(A, "select pulse.withdraw_report($1)", [id]);
    expect(((await as(A, "select status from pulse.reports where id=$1", [id])).rows[0] as { status: string }).status).toBe("ritirata");
  });
  it("attività di un'iniziativa: gestione solo del referente assegnato o admin; collaboratori accettati prendono e completano", async () => {
    await db.exec(`insert into auth.users values ('${AD2}'); insert into pulse.profiles(id,alias,role) values ('${AD2}','Admin 2','admin')`);
    const g = good("Proposta per iniziativa");
    const pid = ((await as(A, "select pulse.create_proposal_draft($1,$2,$3,$4,'',$5,'individuale','ambienti','centrale','Aule',null,true,'{}') as id", [g.t, g.p, g.s, g.b, g.d])).rows[0] as { id: string }).id;
    await db.exec(`reset role; update pulse.proposals set status='in_realizzazione', moderation='approvata', referent_id='${R}' where id='${pid}';
      insert into pulse.initiatives(proposal_id,title,description,referent_id) values ('${pid}','Iniziativa di prova','Descrizione dell''iniziativa di prova','${R}');
      insert into pulse.initiative_members(proposal_id,user_id,area,availability,status) values ('${pid}','${B}','Organizzazione','Occasionale','accettata')`);
    const ini = ((await as(R, "select id from pulse.initiatives where proposal_id=$1", [pid])).rows[0] as { id: string }).id;
    expect(await fails(as(B, "select pulse.add_task($1,'Compito non autorizzato')", [ini]))).toBe(true);
    expect(await fails(as(M, "select pulse.add_task($1,'Compito del moderatore')", [ini]))).toBe(true);
    const tid = ((await as(R, "select pulse.add_task($1,'Censire gli armadietti') as id", [ini])).rows[0] as { id: string }).id;
    expect(await fails(as(A, "select pulse.task_action($1,'prendi')", [tid]))).toBe(true); // non collabora
    await as(B, "select pulse.task_action($1,'prendi')", [tid]);
    expect(await fails(as(A, "select pulse.task_action($1,'completa')", [tid]))).toBe(true);
    await as(B, "select pulse.task_action($1,'completa')", [tid]);
    expect(((await as(R, "select status from pulse.tasks where id=$1", [tid])).rows[0] as { status: string }).status).toBe("completata");
    await as(R, "select pulse.set_initiative_stage($1,'in_corso','si parte con i lavori')", [ini]);
    expect(await fails(as(R, "select pulse.set_initiative_stage($1,'conclusa','chiusura senza esito scritto')", [ini]))).toBe(true);
    await as(AD2, "select pulse.set_initiative_stage($1,'conclusa','lavori terminati con successo', 'Armadietti censiti e riparati, elenco consegnato.')", [ini]);
    expect(await fails(as(R, "select pulse.add_task($1,'Dopo la chiusura')", [ini]))).toBe(true);
  });
  it("attivazione account e raggruppamento: solo chi ha il ruolo; esportazione solo dei propri dati", async () => {
    expect(await fails(as(M, "select pulse.set_active($1,false,'motivo sufficiente qui')", [B]))).toBe(true);
    expect(await fails(as(AD2, "select pulse.set_active($1,false,'motivo sufficiente qui')", [AD2]))).toBe(true);
    expect(await fails(as(AD2, "select pulse.set_active($1,false,'breve')", [B]))).toBe(true);
    const ex = (await as(A, "select pulse.export_my_data() as d")).rows[0] as { d: { profilo: { id: string }; segnalazioni: { author_id: string }[] } };
    expect(ex.d.profilo.id).toBe(A);
    expect(ex.d.segnalazioni.every((r) => r.author_id === A)).toBe(true);
    expect(await fails(as(A, "select pulse.add_to_group(gen_random_uuid(), gen_random_uuid())"))).toBe(true);
    // senza secondo fattore il personale non può usare le nuove funzioni
    expect(await fails(as(AD2, "select pulse.set_active($1,false,'motivo sufficiente qui')", [B], "aal1"))).toBe(true);
  });
});


describe("0005 · profilo alla registrazione", () => {
  it("il ruolo è sempre studente: i metadati scelti da chi si registra non contano", async () => {
    await db.exec("alter table auth.users add column raw_user_meta_data jsonb");
    await db.exec(readFileSync("supabase/migrations/0005_new_user_profile.sql", "utf8"));
    const U = "00000000-0000-0000-0000-0000000000f1";
    await db.exec(`insert into auth.users(id, raw_user_meta_data) values ('${U}', '{"role":"admin","sede":"centrale","alias":"Admin"}')`);
    const p = (await db.query("select role::text r, sede::text s, alias from pulse.profiles where id=$1", [U])).rows[0] as { r: string; s: string; alias: string };
    expect(p.r).toBe("studente");
    expect(p.s).toBe("centrale");
    expect(p.alias).toMatch(/^Studente \d{4}$/);
    expect(await fails(as(U, "select pulse.set_role($1,'admin','promozione non lecita')", [U]))).toBe(true);
  });
});
