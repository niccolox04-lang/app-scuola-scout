import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DB_KEY, createLocalStore, isValidDatabase, memoryKeyValue } from "../src/data/store";
import { DEMO } from "../src/data/seed";
import { makeApi } from "./helpers";

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const SRC = walk("src").filter((f) => /\.(ts|tsx)$/.test(f));

describe("protezione da XSS e codice dinamico (analisi statica)", () => {
  it("nessun HTML grezzo, eval, Function o document.write nel codice", () => {
    for (const f of SRC) {
      const t = readFileSync(f, "utf8");
      for (const bad of ["dangerouslySetInnerHTML", ".innerHTML", "outerHTML", "insertAdjacentHTML", "eval(", "new Function", "document.write"]) expect(t.includes(bad), `${f} usa ${bad}`).toBe(false);
    }
  });
  it("nessuna chiave segreta o service role nel codice del browser", () => {
    for (const f of SRC) expect(/service_role|sb_secret_|SUPABASE_SERVICE/.test(readFileSync(f, "utf8").replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "").replace(/["'`][^"'`\n]*(service_role|sb_secret_)[^"'`\n]*["'`]/g, "")), f).toBe(false);
  });
  it("i collegamenti costruiti con dati dell'utente restano interni (#/)", () => {
    const ok = (h: string) => h.startsWith("`#") || ["m.link", "uri"].includes(h) || h.startsWith('"#');
    for (const f of SRC.filter((x) => x.endsWith(".tsx"))) for (const m of readFileSync(f, "utf8").matchAll(/href=\{([^}]+)\}/g)) expect(ok(m[1]), `${f}: href=${m[1]}`).toBe(true);
  });
});

describe("dati locali corrotti o manomessi", () => {
  it("un archivio non valido viene scartato e si riparte dai dati di prova", () => {
    for (const broken of ["{", "null", '{"version":1}', JSON.stringify({ version: 999 })]) {
      const kv = memoryKeyValue(); kv.setItem(DB_KEY, broken);
      expect(isValidDatabase(createLocalStore(kv).read())).toBe(true);
    }
  });
  it("ruoli inventati, id duplicati o elenchi mancanti non passano il controllo", () => {
    const db = structuredClone(makeApi().kv.getItem(DB_KEY) ? JSON.parse(makeApi().kv.getItem(DB_KEY)!) : createLocalStore(memoryKeyValue()).read());
    expect(isValidDatabase(db)).toBe(true);
    expect(isValidDatabase({ ...db, profiles: db.profiles.map((p: { role: string }, i: number) => (i ? p : { ...p, role: "superadmin" })) })).toBe(false);
    expect(isValidDatabase({ ...db, reports: [...db.reports, db.reports[0]] })).toBe(false);
    expect(isValidDatabase({ ...db, tasks: undefined })).toBe(false);
  });
});

describe("le funzioni di gestione non dipendono dall'interfaccia: lo studente viene rifiutato dal servizio", () => {
  const ids = { r: "r-riservata-1", p: "p-clima", g: "g-clima", u: DEMO.studente2, i: "i-leggii" };
  it("ogni operazione di moderazione, gestione e amministrazione rifiuta uno studente", async () => {
    const { api } = makeApi(); await api.devSignIn(DEMO.studente);
    const calls: [string, () => Promise<unknown>][] = [
      ["queue", () => api.queue()], ["staffReports", () => api.staffReports()], ["staffProposals", () => api.staffProposals()], ["referents", () => api.referents()],
      ["moderateReport", () => api.moderateReport(ids.r, "approva", "motivo di prova valido")], ["moderateProposal", () => api.moderateProposal(ids.p, "approva", "motivo di prova valido")],
      ["listFlags", () => api.listFlags()], ["resolveFlag", () => api.resolveFlag("x", true, "motivo di prova valido")], ["suspendAuthor", () => api.suspendAuthor("report", ids.r, 3, "motivo di prova valido")],
      ["groupSuggestions", () => api.groupSuggestions()], ["createGroup", () => api.createGroup({ title: "Titolo di prova", summary: "s".repeat(40), category: "ambienti", sede: "centrale", topic: "Aule" }, [])],
      ["addToGroup", () => api.addToGroup(ids.g, ids.r)], ["removeFromGroup", () => api.removeFromGroup(ids.r, "motivo di prova valido")], ["assignReferent", () => api.assignReferent(ids.p, DEMO.referente)],
      ["listCollaborations", () => api.listCollaborations(ids.p)], ["reviewCollaboration", () => api.reviewCollaboration("x", true)], ["createInitiative", () => api.createInitiative(ids.p, { title: "Titolo di prova", description: "d".repeat(40) })],
      ["setStage", () => api.setStage(ids.i, "in_corso", "motivo di prova valido")], ["addTask", () => api.addTask(ids.i, "Compito di prova")], ["postUpdate", () => api.postUpdate(ids.p, { kind: "aggiornamento", title: "Titolo prova", body: "b".repeat(30) })],
      ["users", () => api.users()], ["setRole", () => api.setRole(ids.u, "admin", "motivo di prova valido")], ["setActive", () => api.setActive(ids.u, false, "motivo di prova valido")], ["auditLog", () => api.auditLog()],
    ];
    for (const [name, call] of calls) { const e = await call().then(() => null, (x) => x); expect(e, `${name} non ha rifiutato lo studente`).toBeTruthy(); expect(["forbidden", "not_found"], `${name}: ${e?.code}`).toContain(e.code); }
  });
  it("senza sessione ogni operazione è rifiutata", async () => {
    const { api } = makeApi();
    for (const call of [() => api.queue(), () => api.users(), () => api.setRole(ids.u, "admin", "motivo di prova valido"), () => api.createReport({ title: "t", description: "d", category: "ambienti", sede: "centrale", topic: "Aule", visibility: "standard" }), () => api.dashboard(), () => api.exportMyData()])
      expect(await call().then(() => null, (x) => x?.code)).toBe("unauthenticated");
  });
  it("un moderatore non può cambiare ruoli né vedere il registro; un referente non modera", async () => {
    const { api } = makeApi(); await api.devSignIn(DEMO.moderatore);
    expect((await api.setRole(ids.u, "admin", "motivo di prova valido").catch((e) => e)).code).toBe("forbidden");
    expect((await api.auditLog().catch((e) => e)).code).toBe("forbidden");
    await api.devSignIn(DEMO.referente);
    expect((await api.moderateReport(ids.r, "approva", "motivo di prova valido").catch((e) => e)).code).toBe("forbidden");
  });
});
