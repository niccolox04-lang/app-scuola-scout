import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { CONTRACT_METHODS } from "../src/api/contract";
import { createSupabaseApi } from "../src/api/supabaseApi";

/**
 * SupabaseApi eseguita contro le migrazioni su PostgreSQL locale (PGlite). Il "client" è simulato:
 * ogni rpc() diventa una chiamata SQL con parametri NOMINATI, esattamente come fa PostgREST.
 * Nessun server remoto, nessuna credenziale.
 */
let db: PGlite;
const U = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, "0")}`;
const S1 = U(0xc1), S2 = U(0xc2), MOD = U(0xc3), REF = U(0xc4), ADM = U(0xc5), S3 = U(0xc6);

async function as(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${uid}',false); select set_config('request.jwt.claims', '{"aal":"aal2"}', false); set role authenticated;`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
type Api = Record<string, (...a: unknown[]) => Promise<any>>;
const apiFor = (uid: string) => createSupabaseApi({
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    const keys = Object.keys(args);
    const q = `select pulse.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    try { const r = await as(uid, q, keys.map((k) => args[k])); return { data: (r.rows[0] as { r: unknown }).r, error: null }; }
    catch (e) { return { data: null, error: { message: (e as Error).message, code: (e as { code?: string }).code } }; }
  },
} as never, "http://localhost", CONTRACT_METHODS) as unknown as Api;

const text = (n: number, c = "x") => c.repeat(n);
const draft = (t: string) => ({ title: t, problem: text(40, "p"), solution: text(40, "s"), benefits: text(20, "b"), resources: "", difficulties: text(15, "d"), kind: "individuale", category: "ambienti", sede: "centrale", topic: "Aule", groupId: null, wantsCollaborators: true, collaboratorSkills: ["Organizzazione"] });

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
  await db.exec(`insert into auth.users values ('${S1}'),('${S2}'),('${MOD}'),('${REF}'),('${ADM}'),('${S3}');
    insert into pulse.profiles(id,alias,role) values ('${S1}','Alias S1','studente'),('${S2}','Alias S2','studente'),('${MOD}','Moderazione 2','moderatore'),('${REF}','Referente 2','referente'),('${ADM}','Admin 3','admin'),('${S3}','Alias S3','studente')`);
}, 90_000);

const s1 = apiFor(S1), s2 = apiFor(S2), mod = apiFor(MOD), ref = apiFor(REF), adm = apiFor(ADM), s3 = apiFor(S3);

describe("SupabaseApi → funzioni SQL reali", () => {
  it("segnalazione → moderazione → gruppo → sostegno, con tutti i parametri accettati dal database", async () => {
    const ids: string[] = [];
    for (const t of ["Aula studio fredda al mattino", "Riscaldamento debole in aula studio"]) ids.push((await s1.createReport({ title: t, description: text(50, "d"), category: "ambienti", sede: "centrale", topic: "Aule", visibility: "standard" })).id);
    expect(ids.every((i) => /^[0-9a-f-]{36}$/.test(i))).toBe(true);
    for (const id of ids) await mod.moderateReport(id, "approva", "contenuto corretto e pertinente");
    const group = await mod.createGroup({ title: "Temperatura aula studio", summary: text(40, "s"), category: "ambienti", sede: "centrale", topic: "Aule" }, ids);
    expect(group.reports).toHaveLength(2);
    const gid = group.id as string;
    await mod.removeFromGroup(ids[1], "non è lo stesso problema");
    await mod.addToGroup(gid, ids[1]);
    // la risposta di lettura non rivela mai l'autore
    expect(JSON.stringify(await s2.getGroup(gid))).not.toContain(S1);
    expect(JSON.stringify(await s2.listReports({ text: "aula" }))).not.toContain("Alias S1");
    await expect(s2.moderateReport(ids[0], "approva", "tentativo non autorizzato")).rejects.toMatchObject({ code: "forbidden" });
    await s1.withdrawReport(ids[0]);
  });

  it("proposta: bozza → modifica → invio → moderazione → sostegno → referente → iniziativa → attività → conclusione", async () => {
    const pid = (await s1.createDraft(draft("Proposta per l'aula studio"))).id as string;
    await s1.updateDraft(pid, { ...draft("Proposta per l'aula studio"), solution: "nuova soluzione " + text(30, "s") });
    await s1.submitProposal(pid);
    await mod.moderateProposal(pid, "approva", "proposta corretta e pertinente");
    expect(await s2.toggleSupport(pid)).toMatchObject({ id: pid, supportedByMe: true, supportCount: 1, mine: false });
    expect(await s2.toggleSupport(pid)).toMatchObject({ supportedByMe: false, supportCount: 0 });
    expect((await s1.myProposals()).map((p: { id: string }) => p.id)).toContain(pid);
    await s2.requestCollaboration(pid, "Organizzazione", "Occasionale");
    await mod.changeStatus(pid, "attesa_valutazione", "sostegno sufficiente, pronta per la valutazione");
    await mod.assignReferent(pid, REF);
    await mod.changeStatus(pid, "trasferita_referente", "trasferita al referente assegnato");
    await ref.changeStatus(pid, "in_valutazione", "presa in carico della proposta");
    await ref.changeStatus(pid, "approvata", "la scuola approva la proposta");
    await ref.changeStatus(pid, "in_realizzazione", "iniziano i lavori");
    const iid = (await ref.createInitiative(pid, { title: "Iniziativa aula studio", description: "Descrizione dell'iniziativa di prova" })).id as string;
    const member = (await ref.listCollaborations(pid))[0].id as string;
    await ref.reviewCollaboration(member, true);
    const tid = (await ref.addTask(iid, "Misurare la temperatura")).tasks[0].id as string;
    await s2.taskAction(tid, "prendi");
    expect((await s2.taskAction(tid, "completa")).tasks[0]).toMatchObject({ status: "completata", mine: true });
    const upd = await ref.postUpdate(pid, { kind: "aggiornamento", title: "Primi risultati", body: "Abbiamo misurato la temperatura per una settimana." });
    expect(upd).toMatchObject({ proposalId: pid, kind: "aggiornamento", title: "Primi risultati" });
    await ref.setStage(iid, "in_corso", "si parte con i lavori");
    await adm.setStage(iid, "conclusa", "lavori terminati con successo", "Temperatura misurata e dati consegnati alla scuola.");
    expect(await s2.getInitiative(iid)).toMatchObject({ stage: "conclusa", canManage: false });
    expect((await s2.dashboard()).totals.results).toBe(0); // come nell'app: la proposta si chiude con un passaggio proprio
    await ref.changeStatus(pid, "realizzata", "il risultato è stato raggiunto");
    const dash = await s2.dashboard();
    expect(dash.totals.results).toBe(1);
    expect(await s2.listUpdates("risultato")).toEqual([]);
    expect((await s2.listUpdates()).length).toBeGreaterThan(0);
    expect(await s2.listInitiatives({ category: "servizi" })).toEqual([]);
  });

  it("segnalazione di contenuti, sospensione, ruoli e account; esportazione dei propri dati", async () => {
    const pid = (await s1.createDraft(draft("Seconda proposta di prova"))).id as string;
    await s1.submitProposal(pid);
    await mod.moderateProposal(pid, "approva", "proposta corretta e pertinente");
    await s2.flag("proposal", pid, "spam");
    const f = (await mod.listFlags()).find((x: { targetId: string }) => x.targetId === pid).id as string;
    await expect(s2.listFlags()).rejects.toMatchObject({ code: "forbidden" });
    expect((await mod.referents()).map((r: { id: string }) => r.id)).toContain(REF);
    expect((await adm.users()).length).toBe(6);
    expect((await adm.auditLog()).length).toBeGreaterThan(0);
    await expect(mod.users()).rejects.toMatchObject({ code: "forbidden" });
    expect(await s1.me()).toMatchObject({ id: S1, role: "studente" });
    await mod.resolveFlag(f, true, "segnalazione fondata e verificata", false);
    await mod.suspendAuthor("proposal", pid, 3, "sospensione breve di prova");
    await expect(s1.createDraft(draft("Bozza durante la sospensione"))).rejects.toBeTruthy();
    await adm.setRole(S2, "moderatore", "promozione di prova per il test");
    await adm.setRole(S2, "studente", "ritorno a studente dopo il test");
    await adm.setActive(S2, false, "disattivazione di prova breve");
    await adm.setActive(S2, true, "riattivazione dopo la prova");
    expect((await s2.exportMyData()).profilo.id).toBe(S2);
    await expect(s2.setRole(S2, "admin", "auto promozione non lecita")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("immagine allegata: l'approvazione passa dalla funzione dedicata, solo per la moderazione e mai per le riservate", async () => {
    const { id } = await s3.createReport({ title: "Segnalazione con immagine", description: text(50, "i"), category: "ambienti", sede: "centrale", topic: "Aule", visibility: "standard" });
    const { id: rid } = await s3.createReport({ title: "Riservata con immagine", description: text(50, "r"), category: "ambienti", sede: "centrale", topic: "Aule", visibility: "riservata" });
    await db.exec(`update pulse.reports set image_path = '${S3}/a.jpg' where id in ('${id}','${rid}')`);
    await expect(s3.createReport({ title: "Con immagine da caricare", description: text(50, "i"), category: "ambienti", sede: "centrale", topic: "Aule", visibility: "standard", image: "data:image/png;base64,iVBORw0KGgoAAAAA" })).rejects.toMatchObject({ code: "storage" });
    await expect(s2.getReport(rid)).rejects.toMatchObject({ code: "not_found" });
    expect((await mod.queue()).reports.map((r: { id: string }) => r.id)).toContain(id);
    expect(Array.isArray(await mod.groupSuggestions())).toBe(true);
    expect((await mod.staffReports()).map((r: { id: string }) => r.id)).toContain(rid);
    await expect(s2.approveReportImage(id, true)).rejects.toMatchObject({ code: "forbidden" });
    await mod.moderateReport(id, "approva", "contenuto corretto e pertinente", true);
    expect(((await db.query("select image_approved a from pulse.reports where id=$1", [id])).rows[0] as { a: boolean }).a).toBe(true);
    await mod.moderateReport(rid, "presa_in_carico", "presa in carico della riservata");
    await expect(mod.approveReportImage(rid, true)).rejects.toBeTruthy();
  });

  it("decisioni di moderazione sulle segnalazioni: stesso insieme e stesse condizioni dell'applicazione", async () => {
    const { id } = await s3.createReport({ title: "Segnalazione per le transizioni", description: text(50, "t"), category: "ambienti", sede: "centrale", topic: "Aule", visibility: "standard" });
    const st = async () => ((await db.query("select status from pulse.reports where id=$1", [id])).rows[0] as { status: string }).status;
    await expect(mod.moderateReport(id, "risolta", "non ancora presa in carico")).rejects.toBeTruthy(); // in_revisione → risolta non ammesso
    await mod.moderateReport(id, "presa_in_carico", "presa in carico dalla moderazione"); expect(await st()).toBe("presa_in_carico");
    await mod.moderateReport(id, "risolta", "il problema è stato risolto"); expect(await st()).toBe("risolta");
    await mod.moderateReport(id, "nascondi", "nascosta per verifica interna"); expect(await st()).toBe("nascosta");
    await mod.moderateReport(id, "ripristina", "ripristinata dopo la verifica"); expect(await st()).toBe("pubblicata");
    await expect(mod.moderateReport(id, "approva", "già pubblicata, non si approva")).rejects.toBeTruthy();
    await expect(mod.moderateReport(id, "boh", "decisione inesistente qui")).rejects.toBeTruthy();
  });

  it("assistente e somiglianze usano solo dati letti; le riservate non vengono elaborate", async () => {
    const riservata = (await s3.myReports()).find((r: { visibility: string }) => r.visibility === "riservata");
    await expect(s3.aiProposalDraft(riservata.id)).rejects.toMatchObject({ code: "forbidden" });
    expect((await s3.aiRephrase("il riscaldamento non funziona mai nelle aule")).source).toBe("locale");
    expect(Array.isArray(await s3.similarReports({ title: "Aula studio fredda", description: "Il riscaldamento in aula studio è debole", category: "ambienti", sede: "centrale", topic: "Aule" }))).toBe(true);
  });
});
