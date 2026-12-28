import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRACT_METHODS } from "../src/api/contract";
import { cleanFilters, coverageOf, createSupabaseApi, LOCAL_ONLY, NOT_OFFERED, READ_MAP, RPC_MAP, SupabaseApi, toAppError, type SbResult, type SupabaseLikeClient } from "../src/api/supabaseApi";

const sql = ["0001_pulse_schema", "0002_pulse_operations", "0003_pulse_hardening", "0004_pulse_remaining_operations", "0005_new_user_profile", "0006_report_image_review", "0007_pulse_reads"].map((f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8")).join("\n");
/** Firma di ogni funzione SQL: nomi dei parametri e quali sono obbligatori (ultima definizione). */
function signatures() {
  const out = new Map<string, { all: Set<string>; required: Set<string> }>();
  for (const m of sql.matchAll(/create (?:or replace )?function pulse\.(\w+)\(([^)]*)\)/g)) {
    const all = new Set<string>(), required = new Set<string>();
    for (const part of m[2].split(",").map((x) => x.trim()).filter(Boolean)) {
      const name = /^(?:variadic\s+)?(p_\w+)/.exec(part)?.[1]; if (!name) continue;
      all.add(name); if (!/\sdefault\s/i.test(part)) required.add(name);
    }
    out.set(m[1], { all, required });
  }
  return out;
}

const U1 = "00000000-0000-0000-0000-000000000001";

describe("adattatore Supabase (senza alcun collegamento)", () => {
  it("ogni scrittura chiama una funzione SQL esistente con i nomi di parametro giusti e tutti gli obbligatori", () => {
    const sigs = signatures();
    const sample: Record<string, unknown[]> = {
      createReport: [{ title: "t", description: "d", category: "c", sede: "s", topic: "x", visibility: "standard" }], createDraft: [{ title: "t", problem: "p", solution: "s", benefits: "b", resources: "r", difficulties: "d", kind: "k", category: "c", sede: "s", topic: "x", wantsCollaborators: false, collaboratorSkills: [] }],
      updateDraft: ["id", { title: "t", problem: "p", solution: "s", benefits: "b", resources: "r", difficulties: "d", kind: "k", category: "c", sede: "s", topic: "x", wantsCollaborators: false, collaboratorSkills: [] }], createGroup: [{ title: "t", summary: "s", category: "c", sede: "s", topic: "x" }, []],
      createInitiative: ["p", { title: "t", description: "d" }], postUpdate: ["p", { kind: "k", title: "t", body: "b" }],
    };
    for (const [method, { fn, args }] of Object.entries(RPC_MAP)) {
      const sig = sigs.get(fn); expect(sig, `funzione SQL mancante per ${method}: ${fn}`).toBeTruthy();
      const given = Object.keys(args(...(sample[method] ?? ["a", "b", "c", "d"])));
      for (const k of given) expect(sig!.all.has(k), `${method}: parametro ${k} sconosciuto a pulse.${fn}`).toBe(true);
      for (const k of sig!.required) expect(given.includes(k), `${method}: manca il parametro obbligatorio ${k} di pulse.${fn}`).toBe(true);
    }
  });

  it("ogni lettura chiama una funzione SQL esistente (0007) con parametri validi", () => {
    const sigs = signatures();
    for (const [method, { fn, kind, args }] of Object.entries(READ_MAP)) {
      const sig = sigs.get(fn); expect(sig, `funzione SQL mancante per ${method}: ${fn}`).toBeTruthy();
      const given = Object.keys(args(U1)).concat(kind === "list" ? ["p_limit", "p_offset"] : []);
      for (const k of given) expect(sig!.all.has(k), `${method}: parametro ${k} sconosciuto a pulse.${fn}`).toBe(true);
      for (const k of sig!.required) expect(given.includes(k), `${method}: manca ${k} di pulse.${fn}`).toBe(true);
    }
  });

  it("ogni metodo del contratto è implementato e classificato: nessun metodo cade nel ripiego 'non disponibile'", () => {
    const proto = new SupabaseApi(fake().c, "x") as unknown as Record<string, unknown>;
    for (const m of CONTRACT_METHODS) expect(typeof proto[m], `metodo mancante nell'adattatore: ${m}`).toBe("function");
    const cov = coverageOf(CONTRACT_METHODS);
    for (const m of CONTRACT_METHODS) if (!NOT_OFFERED.includes(m)) expect(cov[m], m).not.toBe("non_offerta");
    for (const m of ["listGroups", "getProposal", "listReports", "users"]) expect(cov[m]).toBe("lettura");
    for (const m of ["dashboard", "similarReports", "aiSummarize"]) expect(cov[m]).toBe("calcolata");
    for (const m of ["login", "register", "completeMfa"]) expect(cov[m]).toBe("auth");
    for (const m of ["toggleSupport", "createReport", "setStage"]) expect(cov[m]).toBe("rpc");
    for (const m of LOCAL_ONLY) if (m in cov) expect(cov[m]).toBe("solo_locale");
    expect(cov.revokeSession).toBe("non_offerta");
  });

  it("le schermate chiamano solo metodi del contratto", () => {
    const used = new Set<string>();
    for (const f of readdirSync("src/ui")) for (const m of readFileSync(`src/ui/${f}`, "utf8").matchAll(/\bapi\.(\w+)\(/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((m) => !CONTRACT_METHODS.includes(m))).toEqual([]);
  });

  function fake(opts: { reply?: (fn: string, args?: Record<string, unknown>) => unknown; role?: string; factors?: { id: string; status: string }[]; level?: [string, string]; rpcError?: { message: string; code?: string } } = {}) {
    const calls: { fn: string; args: unknown }[] = []; const signUps: unknown[] = [];
    const ok = <T,>(data: T): SbResult<T> => ({ data, error: null });
    const c = {
      rpc: async (fn: string, args?: Record<string, unknown>) => { calls.push({ fn, args }); if (opts.rpcError) return { data: null, error: opts.rpcError }; if (fn === "my_profile") return ok({ id: U1, alias: "A", role: opts.role ?? "studente" }); return ok(opts.reply ? opts.reply(fn, args) : null); },
      from: () => ({ select: () => Object.assign(Promise.resolve(ok([{ role: opts.role ?? "studente" }])), { eq: async () => ok([{ role: opts.role ?? "studente" }]) }) }),
      auth: {
        signUp: async (a: unknown) => { signUps.push(a); return ok(null); }, signInWithPassword: async () => ok({ user: { id: "u1" } }), signOut: async () => ({ error: null }), resend: async () => ok(null), verifyOtp: async () => ok(null),
        resetPasswordForEmail: async () => ok(null), updateUser: async () => ok(null), getUser: async () => ok({ user: { id: "u1", email: "a@b.it" } }),
        mfa: { enroll: async () => ok({ id: "f1", totp: { secret: "ABCD", uri: "otpauth://x" } }), challenge: async () => ok({ id: "c1" }), verify: async () => ok(null), unenroll: async () => ok(null),
          listFactors: async () => ok({ totp: opts.factors ?? [] }), getAuthenticatorAssuranceLevel: async () => ok({ currentLevel: opts.level?.[0] ?? "aal1", nextLevel: opts.level?.[1] ?? "aal1" }) },
      },
    } as unknown as SupabaseLikeClient;
    return { c, calls, signUps };
  }

  it("la registrazione non invia mai il ruolo e richiede la presa visione", async () => {
    const { c, signUps } = fake(); const api = new SupabaseApi(c, "https://esempio.invalid/");
    await expect(api.register("a@b.it", "una password lunga", "centrale", false)).rejects.toMatchObject({ code: "invalid" });
    await api.register("a@b.it", "una password lunga", "centrale", true);
    expect(JSON.stringify(signUps)).not.toMatch(/role|ruolo|admin/i);
  });
  it("il personale senza secondo fattore deve configurarlo; chi lo ha deve verificarlo", async () => {
    const a = new SupabaseApi(fake({ role: "admin" }).c, "x"); expect(await a.login("a@b.it", "pw")).toMatchObject({ kind: "enroll" });
    const b = new SupabaseApi(fake({ role: "moderatore", factors: [{ id: "f1", status: "verified" }], level: ["aal1", "aal2"] }).c, "x"); expect(await b.login("a@b.it", "pw")).toMatchObject({ kind: "mfa" });
    const s = new SupabaseApi(fake({ role: "studente" }).c, "x"); expect(await s.login("a@b.it", "pw")).toEqual({ kind: "ok" });
  });
  it("gli errori del database diventano errori dell'applicazione senza dettagli interni", async () => {
    const { c } = fake({ rpcError: { message: "non consentito", code: "42501" } });
    await expect(createSupabaseApi(c, "x", CONTRACT_METHODS).toggleSupport(U1)).rejects.toMatchObject({ code: "forbidden" });
    for (const [code, want] of [["P0002", "not_found"], ["22023", "invalid"], ["23505", "conflict"], ["54000", "rate_limited"], ["PGRST301", "unauthenticated"]]) expect(toAppError({ message: "x", code }).code).toBe(want);
    for (const message of ['duplicate key value violates unique constraint "reports_pkey"', "permission denied for table pulse.reports", "column r.secret does not exist"]) {
      for (const code of ["23505", "42501", "XX000"]) expect(toAppError({ message, code }).message).not.toContain(message.slice(0, 12));
    }
    const down = { ...fake().c, rpc: () => Promise.reject(new TypeError("fetch failed")) } as unknown as SupabaseLikeClient;
    await expect(new SupabaseApi(down, "x").listReports()).rejects.toMatchObject({ name: "AppError", message: expect.stringContaining("non raggiungibile") });
  });

  it("risposte non valide vengono rifiutate, non mostrate", async () => {
    for (const reply of [null, [], { items: "no", total: 1 }, { items: [{ id: U1 }], total: 1 }, { items: [{ id: "non-uuid", title: "t", status: "s", visibility: "v", date: "d" }], total: 1 }]) {
      await expect(new SupabaseApi(fake({ reply: () => reply }).c, "x").listReports(), JSON.stringify(reply)).rejects.toMatchObject({ code: "invalid" });
    }
    await expect(new SupabaseApi(fake({ reply: () => ({}) }).c, "x").getProposal(U1)).rejects.toMatchObject({ code: "invalid" });
    await expect(new SupabaseApi(fake({ reply: () => "boh" }).c, "x").toggleSupport(U1)).rejects.toMatchObject({ code: "invalid" });
  });

  it("argomenti non validi non partono verso il servizio", async () => {
    const { c, calls } = fake(); const api = new SupabaseApi(c, "x");
    await expect(api.toggleSupport("p1")).rejects.toMatchObject({ code: "invalid" });
    await expect(api.getReport("' or 1=1 --")).rejects.toMatchObject({ code: "invalid" });
    await expect(api.setRole(U1, "root" as never, "motivo lungo abbastanza")).rejects.toMatchObject({ code: "invalid" });
    await expect(api.moderateReport(U1, "cancella" as never, "motivo lungo abbastanza")).rejects.toMatchObject({ code: "invalid" });
    await expect(api.suspendAuthor("report", U1, 9999, "motivo lungo abbastanza")).rejects.toMatchObject({ code: "invalid" });
    expect(calls).toEqual([]);
    expect(cleanFilters({ category: "ambienti", sort: "x; drop", text: "a".repeat(500), altro: 1, needsCollaborators: true })).toEqual({ category: "ambienti", needsCollaborators: true });
  });

  it("le liste scorrono tutte le pagine; le liste vuote restano vuote", async () => {
    const row = (n: number) => ({ id: `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`, title: "t", status: "pubblicata", visibility: "standard", date: "2026-01-01" });
    const { c, calls } = fake({ reply: (_f, a) => ({ items: Array.from({ length: Math.min(100, 230 - (a!.p_offset as number)) }, (_, i) => row((a!.p_offset as number) + i)), total: 230 }) });
    expect(await new SupabaseApi(c, "x").listReports()).toHaveLength(230);
    expect(calls.map((x) => (x.args as { p_offset: number }).p_offset)).toEqual([0, 100, 200]);
    const empty = new SupabaseApi(fake({ reply: () => ({ items: [], total: 0 }) }).c, "x");
    expect(await empty.listReports()).toEqual([]);
    expect((await empty.dashboard()).totals).toEqual({ problems: 0, proposals: 0, initiatives: 0, results: 0 });
  });

  it("sessioni e codici di recupero: dichiara ciò che il servizio non offre, senza inventare dispositivi", async () => {
    const api = new SupabaseApi(fake().c, "x");
    expect(api.authCapabilities()).toMatchObject({ simulated: false, sessionList: false, sessionRevokeOne: false, recoveryCodes: false });
    expect(await api.listSessions()).toEqual([{ id: "corrente", device: "Questo dispositivo", createdAt: 0, current: true }]);
    await expect(api.revokeSession("altro")).rejects.toMatchObject({ code: "invalid" });
    expect(await api.accountInfo()).toMatchObject({ email: "a@b.it", recoveryLeft: 0, simulatedSession: false });
    expect(api.demoPeekSecret()).toBeNull();
    await expect(api.devSignIn("x")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("le chiamate usano i nomi SQL previsti", async () => {
    const { c, calls } = fake();
    const api = new SupabaseApi(c, "x");
    await api.call("toggleSupport", U1).catch(() => undefined);
    await api.call("setStage", U1, "in_corso", "motivo valido qui");
    expect(calls).toEqual([{ fn: "toggle_support", args: { p_proposal: U1 } }, { fn: "set_initiative_stage", args: { p_id: U1, p_stage: "in_corso", p_reason: "motivo valido qui", p_outcome: null } }]);
  });
});
