import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

/** Letture SQL (migrazione 0007) su PostgreSQL locale: forma dei dati, isolamento tra utenti, ruoli, riservate, paginazione. */
let db: PGlite;
const U = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, "0")}`;
const S1 = U(0xd1), S2 = U(0xd2), MOD = U(0xd3), REF = U(0xd4), ADM = U(0xd5);
const txt = (n: number, c = "x") => c.repeat(n);

async function as(uid: string, sql: string, params: unknown[] = [], aal = "aal2") {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${uid}',false); select set_config('request.jwt.claims', '{"aal":"${aal}"}', false); set role authenticated;`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
const call = async <T = any>(uid: string, fn: string, params: unknown[] = [], aal = "aal2"): Promise<T> =>
  ((await as(uid, `select pulse.${fn}(${params.map((_, i) => `$${i + 1}`).join(",")}) as r`, params, aal)).rows[0] as { r: T }).r;
const fails = (p: Promise<unknown>) => p.then(() => false, () => true);
const code = (p: Promise<unknown>) => p.then(() => "", (e) => (e as { code?: string }).code ?? "?");

let RPUB: string, RPRIV: string, RPEND: string, GRP: string, PDRAFT: string, PPUB: string, PEND: string, INI: string;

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
    grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated; grant execute on function storage.foldername to authenticated;
  `);
  for (const f of ["0001_pulse_schema", "0002_pulse_operations", "0003_pulse_hardening", "0004_pulse_remaining_operations", "0006_report_image_review", "0007_pulse_reads"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await db.exec(`
    insert into auth.users values ('${S1}'),('${S2}'),('${MOD}'),('${REF}'),('${ADM}');
    insert into pulse.profiles(id,alias,role) values ('${S1}','Alias D1','studente'),('${S2}','Alias D2','studente'),('${MOD}','Moderazione D','moderatore'),('${REF}','Referente D','referente'),('${ADM}','Admin D','admin');
    insert into pulse.report_groups(id,title,summary,category,sede,topic,created_by) values ('00000000-0000-0000-0000-0000000000f1','Temperatura aula studio','${txt(40, "s")}','ambienti','centrale','Aule','${MOD}');
  `);
  const ins = async (uid: string, title: string, vis: string, status: string, extra = "") => ((await db.query(
    `insert into pulse.reports(author_id,title,description,category,sede,topic,visibility,status,group_id${extra ? "," + extra.split("=")[0] : ""}) values ($1,$2,$3,'ambienti','centrale','Aule',$4,$5,${status === "pubblicata" ? "'00000000-0000-0000-0000-0000000000f1'" : "null"}${extra ? "," + extra.split("=")[1] : ""}) returning id`,
    [uid, title, txt(50, "d"), vis, status])).rows[0] as { id: string }).id;
  RPUB = await ins(S1, "Aula studio fredda al mattino", "standard", "pubblicata");
  RPRIV = await ins(S1, "Riservata presa in carico", "riservata", "presa_in_carico");
  RPEND = await ins(S1, "Segnalazione in revisione", "standard", "in_revisione");
  GRP = "00000000-0000-0000-0000-0000000000f1";
  const prop = async (author: string, title: string, status: string, moderation: string, ref = "null", extra = "") => ((await db.query(
    `insert into pulse.proposals(author_id,group_id,title,problem,solution,benefits,difficulties,kind,category,sede,topic,status,moderation,referent_id,wants_collaborators) values
     ($1,${GRP ? `'${GRP}'` : "null"},$2,$3,$4,$5,$6,'individuale','ambienti','centrale','Aule',$7,$8,${ref},${extra || "false"}) returning id`,
    [author, title, txt(40, "p"), txt(40, "s"), txt(20, "b"), txt(15, "d"), status, moderation])).rows[0] as { id: string }).id;
  PDRAFT = await prop(S1, "Bozza non inviata", "bozza", "non_inviata");
  PPUB = await prop(S1, "Proposta pubblica sul clima", "raccolta_sostegno", "approvata", "null", "true");
  PEND = await prop(S2, "Proposta in revisione", "raccolta_sostegno", "in_revisione");
  await db.exec(`insert into pulse.proposal_support(proposal_id,user_id) values ('${PPUB}','${S2}');
    insert into pulse.status_history(target_type,target_id,from_status,to_status,actor_id,actor_role,reason) values ('report','${RPUB}',null,'in_revisione','${S1}','studente','Segnalazione inviata alla moderazione.');
    insert into pulse.updates(proposal_id,author_id,author_role,kind,title,body) values ('${PPUB}','${REF}','referente','aggiornamento','Primo aggiornamento','${txt(30, "u")}');`);
  const pr = await prop(S1, "Proposta in realizzazione", "in_realizzazione", "approvata", `'${REF}'`);
  INI = ((await db.query(`insert into pulse.initiatives(proposal_id,title,description,referent_id) values ($1,'Iniziativa di prova','${txt(30, "i")}','${REF}') returning id`, [pr])).rows[0] as { id: string }).id;
  await db.exec(`insert into pulse.tasks(initiative_id,title,status,assignee_id) values ('${INI}','Misurare la temperatura','assegnata','${S2}');
    insert into pulse.initiative_members(proposal_id,user_id,area,availability,status) values ('${pr}','${S2}','Organizzazione','Occasionale','accettata')`);
}, 90_000);

const items = (r: { items: any[] }) => r.items;

describe("letture SQL · isolamento e riservatezza", () => {
  it("l'elenco pubblico contiene solo segnalazioni standard pubblicate e non espone l'autore", async () => {
    const r = await call(S2, "list_reports");
    expect(r.total).toBe(1);
    expect(items(r)[0]).toMatchObject({ id: RPUB, mine: false, history: [], moderationNote: null, flags: [] });
    expect(JSON.stringify(r)).not.toMatch(/author|authorId|author_id/i);
    expect(JSON.stringify(r)).not.toContain(S1);
  });
  it("my_reports mostra solo le proprie, anche non pubbliche e riservate", async () => {
    expect(((await call(S1, "my_reports")).items as { id: string }[]).map((x) => x.id).sort()).toEqual([RPUB, RPRIV, RPEND].sort());
    expect((await call(S2, "my_reports")).total).toBe(0);
  });
  it("get_report: altro studente → non trovata, uguale per 'non esiste'; l'autore e la moderazione la vedono", async () => {
    expect(await code(call(S2, "get_report", [RPEND]))).toBe("P0002");
    expect(await code(call(S2, "get_report", [RPRIV]))).toBe("P0002");
    expect(await code(call(S2, "get_report", [U(0x99)]))).toBe("P0002");
    expect((await call(S1, "get_report", [RPRIV])).mine).toBe(true);
    const m = await call(MOD, "get_report", [RPRIV]);
    expect(m).toMatchObject({ id: RPRIV, mine: false });
    expect(JSON.stringify(m)).not.toContain(S1);
  });
  it("la lettura di una riservata da parte della moderazione viene registrata; quella dell'autore no", async () => {
    const n = async () => ((await db.query("select count(*)::int n from pulse.audit_logs where action='riservata.lettura'")).rows[0] as { n: number }).n;
    const before = await n();
    await call(S1, "get_report", [RPRIV]);
    expect(await n()).toBe(before);
    await call(MOD, "get_report", [RPRIV]);
    expect(await n()).toBe(before + 1);
  });
  it("cronologia e note: visibili all'autore e alla moderazione, non agli altri", async () => {
    expect((await call(S1, "get_report", [RPUB])).history).toHaveLength(1);
    expect((await call(MOD, "get_report", [RPUB])).history).toHaveLength(1);
    expect((await call(S2, "get_report", [RPUB])).history).toEqual([]);
  });
  it("l'immagine non è mai nel JSON e il percorso privato compare solo a chi può vederla", async () => {
    await db.exec(`update pulse.reports set image_path = '${S1}/a.jpg', image_approved = false where id = '${RPUB}'`);
    expect((await call(S1, "get_report", [RPUB])).imagePath).toBe(`${S1}/a.jpg`);
    expect((await call(MOD, "get_report", [RPUB])).imagePath).toBe(`${S1}/a.jpg`);
    expect((await call(S2, "get_report", [RPUB])).imagePath).toBeNull();
    await db.exec(`update pulse.reports set image_approved = true where id = '${RPUB}'`);
    const other = await call(S2, "get_report", [RPUB]);
    expect(other.imagePath).toBe(`${S1}/a.jpg`);
    expect(other.image).toBeNull();
    await db.exec(`update pulse.reports set image_path = null, image_approved = false where id = '${RPUB}'`);
  });
  it("staff_reports e code di moderazione: solo moderazione/amministrazione, con secondo fattore", async () => {
    expect(await code(call(S1, "staff_reports"))).toBe("42501");
    expect(await code(call(MOD, "staff_reports", [], "aal1"))).toBe("42501");
    expect((await call(MOD, "staff_reports")).total).toBe(3);
    const q = await call(MOD, "moderation_queue");
    expect(q.reports.map((r: { id: string }) => r.id)).toEqual([RPEND]);
    expect(q.proposals.map((p: { id: string }) => p.id)).toEqual([PEND]);
    expect(q.reservedOpen.map((r: { id: string }) => r.id)).toEqual([RPRIV]);
    expect(await code(call(S1, "moderation_queue"))).toBe("42501");
  });
  it("senza sessione nessuna lettura funziona", async () => {
    await db.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role authenticated");
    for (const fn of ["list_reports", "list_groups", "list_proposals", "list_initiatives", "my_profile"]) expect(await fails(db.query(`select pulse.${fn}()`)), fn).toBe(true);
    await db.exec("reset role");
    expect(await fails(db.exec("set role anon; select pulse.list_reports()"))).toBe(true);
    await db.exec("reset role");
  });
});

describe("letture SQL · filtri, paginazione, ordinamento", () => {
  it("filtri per testo (con caratteri jolly resi letterali), categoria e argomento", async () => {
    expect((await call(S2, "list_reports", [{ text: "fredda" }])).total).toBe(1);
    expect((await call(S2, "list_reports", [{ text: "%" }])).total).toBe(0);
    expect((await call(S2, "list_reports", [{ text: "_" }])).total).toBe(0);
    expect((await call(S2, "list_reports", [{ category: "servizi" }])).items).toEqual([]);
    expect((await call(S2, "list_reports", [{ topic: "Aule", sede: "centrale" }])).total).toBe(1);
  });
  it("limite e scostamento sono limitati; i valori assurdi non rompono nulla", async () => {
    const r = await call(MOD, "staff_reports", [1, 1]);
    expect(r.items).toHaveLength(1); expect(r.total).toBe(3);
    expect((await call(MOD, "staff_reports", [-5, -9])).items.length).toBeGreaterThan(0);
    expect((await call(MOD, "staff_reports", [100000, 0])).items.length).toBe(3);
    expect((await call(MOD, "staff_reports", [10, 50])).items).toEqual([]);
  });
  it("le proposte sono ordinate per sostegno, o per data con sort=recenti", async () => {
    const bySupport = (await call(S1, "list_proposals")).items.map((p: { id: string }) => p.id);
    expect(bySupport[0]).toBe(PPUB);
    const r = await call(S1, "list_proposals", [{ sort: "recenti" }]);
    expect(r.total).toBe(bySupport.length);
  });
  it("il filtro 'cerca collaboratori' restituisce solo proposte che li cercano e in fase utile", async () => {
    const r = await call(S2, "list_proposals", [{ needsCollaborators: true }]);
    expect(r.items.map((p: { id: string }) => p.id)).toEqual([PPUB]);
  });
});

describe("letture SQL · proposte, iniziative, gruppi", () => {
  it("proposta pubblica: conteggi, azioni consentite e nessuna identità", async () => {
    const p = await call(S2, "get_proposal", [PPUB]);
    expect(p).toMatchObject({ supportCount: 1, supportedByMe: true, mine: false, canSupport: true, canCollaborate: true, referentId: null, assignedToMe: false, transitions: [] });
    expect(JSON.stringify(p)).not.toContain(S1);
    const mine = await call(S1, "get_proposal", [PPUB]);
    expect(mine).toMatchObject({ mine: true, canSupport: false, transitions: ["archiviata"] });
    expect(p.updates).toHaveLength(1);
  });
  it("bozza e proposta in revisione: solo l'autore e la moderazione; per gli altri non esistono", async () => {
    expect(await code(call(S2, "get_proposal", [PDRAFT]))).toBe("P0002");
    expect(await code(call(S1, "get_proposal", [PEND]))).toBe("P0002");
    expect((await call(S2, "get_proposal", [PEND])).mine).toBe(true);
    expect((await call(MOD, "get_proposal", [PEND])).id).toBe(PEND);
    expect(await code(call(MOD, "get_proposal", [PDRAFT]))).toBe("P0002"); // la bozza non è mai visibile alla moderazione
    const draft = await call(S1, "get_proposal", [PDRAFT]);
    expect(draft.transitions).toEqual(["archiviata"]); // l'invio ha un percorso dedicato
  });
  it("my_proposals e staff_proposals rispettano il ruolo", async () => {
    expect((await call(S1, "my_proposals")).total).toBe(3);
    expect(await code(call(S1, "staff_proposals"))).toBe("42501");
    expect((await call(MOD, "staff_proposals")).items.map((p: { id: string }) => p.id)).not.toContain(PDRAFT);
    const r = await call(REF, "staff_proposals");
    expect(r.total).toBe(1); // solo quelle assegnate al referente
  });
  it("iniziativa: compiti, membri e assegnatari visibili solo a chi gestisce", async () => {
    const asRef = await call(REF, "get_initiative", [INI]);
    expect(asRef).toMatchObject({ canManage: true, isMember: false });
    expect(asRef.tasks[0].assignee).toBe("Alias D2");
    const asS2 = await call(S2, "get_initiative", [INI]);
    expect(asS2).toMatchObject({ canManage: false, isMember: true });
    expect(asS2.tasks[0]).toMatchObject({ mine: true, assignee: null });
    expect((await call(S2, "list_initiatives", [{ status: "in_preparazione" }])).total).toBe(1);
    expect((await call(S2, "list_initiatives", [{ status: "conclusa" }])).total).toBe(0);
  });
  it("gruppo: solo le segnalazioni pubbliche e il conteggio completo riservato alla moderazione", async () => {
    const g = await call(S2, "get_group", [GRP]);
    expect(g.reports.map((r: { id: string }) => r.id)).toEqual([RPUB]);
    expect(g.totalLinked).toBeNull();
    expect(g.proposalIds).toContain(PPUB);
    expect((await call(MOD, "get_group", [GRP])).totalLinked).toBeGreaterThanOrEqual(1);
    expect(await code(call(S2, "get_group", [U(0x98)]))).toBe("P0002");
    expect((await call(S2, "list_groups", [{ text: "temperatura" }])).total).toBe(1);
  });
  it("aggiornamenti pubblici, con filtro sul tipo valido", async () => {
    expect((await call(S2, "list_updates")).total).toBe(1);
    expect((await call(S2, "list_updates", ["risultato"])).items).toEqual([]);
    expect(await code(call(S2, "list_updates", ["inventato"]))).toBe("22023");
  });
});

describe("letture SQL · gestione e ruoli", () => {
  it("utenti e registro: solo amministrazione; referenti e segnalazioni abusive: anche moderazione", async () => {
    for (const fn of ["list_users", "list_audit"]) {
      expect(await code(call(S1, fn)), fn).toBe("42501");
      expect(await code(call(MOD, fn)), fn).toBe("42501");
      expect(await code(call(ADM, fn, [], "aal1")), fn).toBe("42501");
      expect((await call(ADM, fn)).total).toBeGreaterThan(0);
    }
    const users = await call(ADM, "list_users");
    expect(JSON.stringify(users)).not.toMatch(/email/i);
    expect(users.items[0]).toHaveProperty("alias");
    expect(await code(call(S1, "list_referents"))).toBe("42501");
    expect((await call(MOD, "list_referents"))).toEqual([{ id: REF, alias: "Referente D" }]);
    expect(await code(call(S1, "list_flags"))).toBe("42501");
    expect((await call(MOD, "list_flags")).items).toEqual([]);
  });
  it("collaborazioni: solo chi gestisce la proposta", async () => {
    expect(await code(call(S1, "list_collaborations", [PPUB]))).toBe("42501");
    expect(await code(call(REF, "list_collaborations", [PPUB]))).toBe("42501"); // non assegnata a lui
    expect(Array.isArray(await call(MOD, "list_collaborations", [PPUB]))).toBe(true);
    expect(await code(call(MOD, "list_collaborations", [U(0x97)]))).toBe("P0002");
  });
  it("un referente non può accettare o rifiutare collaborazioni di proposte non assegnate a lui (NULL nel controllo)", async () => {
    const m = ((await db.query("select id from pulse.initiative_members limit 1")).rows[0] as { id: string }).id;
    const prop = ((await db.query("select proposal_id p from pulse.initiative_members where id=$1", [m])).rows[0] as { p: string }).p;
    await db.exec(`update pulse.proposals set referent_id = null where id = '${prop}'`);
    expect(await code(call(REF, "review_collaboration", [m, true]))).toBe("42501");
    await db.exec(`update pulse.proposals set referent_id = '${REF}' where id = '${prop}'`);
    expect(await code(call(REF, "review_collaboration", [m, true]))).toBe("");
  });
  it("my_profile restituisce solo i dati dell'utente che chiede", async () => {
    expect(await call(S1, "my_profile")).toMatchObject({ id: S1, alias: "Alias D1", role: "studente" });
  });
  it("immagini: visibili agli altri solo se approvate, standard e pubbliche; il proprietario può rimuovere solo il proprio file", async () => {
    const path = `${S1}/pub.jpg`, pathPriv = `${S1}/priv.jpg`, other = `${S2}/x.jpg`;
    await db.exec(`update pulse.reports set image_path='${path}', image_approved=false where id='${RPUB}';
      update pulse.reports set image_path='${pathPriv}', image_approved=true where id='${RPRIV}';
      insert into storage.objects(bucket_id,name,owner) values ('pulse-images','${path}','${S1}'),('pulse-images','${pathPriv}','${S1}'),('pulse-images','${other}','${S2}')`);
    const visible = async (uid: string) => (await as(uid, `select name from storage.objects where bucket_id='pulse-images' order by name`)).rows.map((r) => (r as { name: string }).name);
    expect(await visible(S2)).toEqual([other]); // non approvata e riservata: nessuna visibilità per altri
    await db.exec(`update pulse.reports set image_approved=true where id='${RPUB}'`);
    expect(await visible(S2)).toEqual([path, other].sort());
    await db.exec(`update pulse.reports set status='nascosta' where id='${RPUB}'`);
    expect(await visible(S2)).toEqual([other]); // nascosta: non più pubblica
    await db.exec(`update pulse.reports set status='pubblicata' where id='${RPUB}'`);
    expect((await as(S2, `delete from storage.objects where name='${path}' returning name`)).rows).toHaveLength(0); // non è la sua cartella
    expect((await as(S1, `delete from storage.objects where name='${path}' returning name`)).rows).toHaveLength(1);
  });
  it("ritiro: solo l'autore, e l'immagine viene sganciata dalla segnalazione", async () => {
    await db.exec(`update pulse.reports set image_path='${S1}/w.jpg', image_approved=true where id='${RPEND}'`);
    expect(await code(call(S2, "withdraw_report", [RPEND]))).toBe("42501");
    await call(S1, "withdraw_report", [RPEND]);
    expect((await db.query("select status, image_path, image_approved from pulse.reports where id=$1", [RPEND])).rows[0]).toMatchObject({ status: "ritirata", image_path: null, image_approved: false });
    expect(await code(call(S1, "withdraw_report", [RPEND]))).toBe("42501");
  });
  it("le funzioni interne non sono eseguibili dai client", async () => {
    for (const q of [`select pulse._me()`, `select pulse._report_json(null::pulse.profiles, null::pulse.reports)`, `select pulse._pat('x')`]) expect(await fails(as(S1, q)), q).toBe(true);
  });
});
