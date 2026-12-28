import { describe, expect, it } from "vitest";
import { DEMO_PASSWORD } from "../src/auth/localAuth";
import { totpAt } from "../src/auth/totp";
import { LocalApi } from "../src/api/localApi";
import { createLocalStore, memoryKeyValue } from "../src/data/store";

function mk() {
  const clock = { t: Date.parse("2026-12-06T10:00:00Z") };
  const kv = memoryKeyValue(), session = memoryKeyValue(), authKv = memoryKeyValue();
  const make = (s = session) => new LocalApi(createLocalStore(kv, () => clock.t), s, () => clock.t, authKv, 1000);
  return { api: make(), make, clock, session };
}
const tokenOf = (api: LocalApi, kind: string) => decodeURIComponent(/token=([^&]+)/.exec(api.mailbox().find((m) => m.link?.includes(kind))!.link!)![1]);
const GOOD = "cavallo batteria graffetta nuvola";

describe("registrazione e verifica email", () => {
  it("non si accede prima di confermare l'email; poi sì", async () => {
    const { api } = mk();
    await api.register("Anna.Test@scuola.it", GOOD, "centrale", true);
    await expect(api.login("anna.test@scuola.it", GOOD)).rejects.toThrow(/confermare l'indirizzo/);
    await api.verifyEmail(tokenOf(api, "verifica"));
    await expect(api.verifyEmail(tokenOf(api, "verifica"))).rejects.toThrow(/non valido/); // monouso
    expect((await api.login("anna.test@scuola.it", GOOD)).kind).toBe("ok");
    const me = await api.me(); expect(me?.role).toBe("studente"); expect(me?.alias).toMatch(/^Studente \d{4}$/);
  });
  it("rifiuta password debole, email non valida, mancanza di conferma regole", async () => {
    const { api } = mk();
    await expect(api.register("a@b.it", "corta", "centrale", true)).rejects.toMatchObject({ fields: { password: expect.any(String) } });
    await expect(api.register("nonemail", GOOD, "centrale", true)).rejects.toMatchObject({ fields: { email: expect.any(String) } });
    await expect(api.register("a@b.it", GOOD, "centrale", false)).rejects.toMatchObject({ code: "invalid" });
  });
  it("email già registrata: stessa risposta, nessun secondo account", async () => {
    const { api } = mk();
    await api.register("x@scuola.it", GOOD, "centrale", true);
    await expect(api.register("x@scuola.it", GOOD, "centrale", true)).resolves.toBeUndefined();
    expect(api.mailbox().filter((m) => m.subject.includes("già un account")).length).toBe(1);
    expect((await api.demoLoginInfo()).length).toBeGreaterThan(0);
  });
});

describe("accesso", () => {
  it("errori identici per email inesistente e password errata; blocco dopo 5 tentativi", async () => {
    const { api, clock } = mk();
    await api.register("b@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica"));
    const m1 = await api.login("b@scuola.it", "sbagliata-sbagliata").catch((e) => e.message);
    const m2 = await api.login("nessuno@scuola.it", "sbagliata-sbagliata").catch((e) => e.message);
    expect(m1).toBe(m2);
    for (let i = 0; i < 4; i++) await api.login("b@scuola.it", "sbagliata-sbagliata").catch(() => null);
    await expect(api.login("b@scuola.it", GOOD)).rejects.toMatchObject({ code: "rate_limited" });
    clock.t += 16 * 60_000;
    expect((await api.login("b@scuola.it", GOOD)).kind).toBe("ok");
  });
});

describe("recupero password", () => {
  it("reimposta, invalida sessioni e collegamento, e non rivela se l'account esiste", async () => {
    const { api, make } = mk();
    await api.register("c@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica"));
    await api.login("c@scuola.it", GOOD);
    const other = make(memoryKeyValue()); await other.login("c@scuola.it", GOOD); expect(await other.me()).not.toBeNull();
    await expect(api.requestPasswordReset("sconosciuto@scuola.it")).resolves.toBeUndefined();
    expect(api.mailbox().some((m) => m.to === "sconosciuto@scuola.it")).toBe(false);
    await api.requestPasswordReset("c@scuola.it");
    const tok = tokenOf(api, "reimposta");
    await expect(api.resetPassword(tok, "debole")).rejects.toMatchObject({ code: "invalid" });
    await api.resetPassword(tok, "nuova passphrase molto lunga 77");
    await expect(api.resetPassword(tok, "altra passphrase molto lunga 88")).rejects.toThrow(/non valido/);
    expect(await other.me()).toBeNull(); // sessione precedente revocata
    await expect(api.login("c@scuola.it", GOOD)).rejects.toThrow();
    expect((await api.login("c@scuola.it", "nuova passphrase molto lunga 77")).kind).toBe("ok");
  });
  it("il collegamento scade dopo 30 minuti", async () => {
    const { api, clock } = mk();
    await api.register("d@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica"));
    await api.requestPasswordReset("d@scuola.it"); const tok = tokenOf(api, "reimposta");
    clock.t += 31 * 60_000;
    await expect(api.resetPassword(tok, "nuova passphrase molto lunga 77")).rejects.toThrow(/scaduto/);
  });
  it("cambio password: richiede quella attuale, la sessione corrente resta, le altre decadono", async () => {
    const { api, make } = mk();
    await api.register("e@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica")); await api.login("e@scuola.it", GOOD);
    const other = make(memoryKeyValue()); await other.login("e@scuola.it", GOOD);
    await expect(api.changePassword("errata errata errata", "nuova passphrase molto lunga 77")).rejects.toMatchObject({ code: "invalid" });
    await api.changePassword(GOOD, "nuova passphrase molto lunga 77");
    expect(await api.me()).not.toBeNull(); expect(await other.me()).toBeNull();
  });
});

describe("verifica in due passaggi per il personale", () => {
  it("il personale non entra senza secondo fattore; recupero monouso", async () => {
    const { api, make, clock } = mk();
    const email = "moderatore@demo.cavpulse.invalid";
    const r = await api.login(email, DEMO_PASSWORD);
    expect(r.kind).toBe("enroll"); if (r.kind !== "enroll") return;
    expect(await api.me()).toBeNull(); // nessuna sessione finché non c'è il secondo fattore
    const { secret } = await api.enrollStart(r.pending);
    await expect(api.enrollConfirm(r.pending, "000000")).rejects.toThrow();
    const recovery = await api.enrollConfirm(r.pending, await totpAt(secret, clock.t));
    expect(recovery.length).toBe(8);
    expect((await api.me())?.role).toBe("moderatore");
    await expect(api.queue()).resolves.toBeDefined();
    // secondo accesso: serve il codice; un codice già usato non vale di nuovo
    clock.t += 60_000;
    const b = make(memoryKeyValue()); const r2 = await b.login(email, DEMO_PASSWORD); expect(r2.kind).toBe("mfa"); if (r2.kind !== "mfa") return;
    await expect(b.completeMfa(r2.pending, "123456")).rejects.toThrow(/non corretto/);
    await b.completeMfa(r2.pending, recovery[0]); expect(await b.me()).not.toBeNull();
    const c = make(memoryKeyValue()); const r3 = await c.login(email, DEMO_PASSWORD); if (r3.kind !== "mfa") throw new Error("mfa");
    await expect(c.completeMfa(r3.pending, recovery[0])).rejects.toThrow(); // monouso
    await c.completeMfa(r3.pending, await totpAt(secret, clock.t + 30_000)); expect(await c.me()).not.toBeNull();
    await expect(b.mfaDisable(DEMO_PASSWORD, "000000")).rejects.toMatchObject({ code: "forbidden" });
  });
  it("uno studente può attivare e disattivare il secondo fattore volontariamente", async () => {
    const { api, clock } = mk();
    await api.register("f@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica")); await api.login("f@scuola.it", GOOD);
    const { secret } = await api.mfaSetupStart(); await api.mfaSetupConfirm(await totpAt(secret, clock.t));
    expect((await api.accountInfo()).mfaEnabled).toBe(true);
    clock.t += 31_000;
    await api.mfaDisable(GOOD, await totpAt(secret, clock.t)); expect((await api.accountInfo()).mfaEnabled).toBe(false); expect(await api.me()).not.toBeNull();
  });
});

describe("gestione delle sessioni", () => {
  it("elenca i dispositivi, chiude le altre sessioni, e il logout rimuove la propria", async () => {
    const { api, make } = mk();
    await api.register("g@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica")); await api.login("g@scuola.it", GOOD);
    const other = make(memoryKeyValue()); await other.login("g@scuola.it", GOOD);
    const list = await api.listSessions(); expect(list.length).toBe(2); expect(list.filter((s) => s.current).length).toBe(1);
    const cur = list.find((s) => s.current)!;
    await expect(api.revokeSession(cur.id)).rejects.toMatchObject({ code: "invalid" });
    const o = list.find((s) => !s.current)!; await api.revokeSession(o.id);
    expect(await other.me()).toBeNull(); expect(await api.me()).not.toBeNull();
    const third = make(memoryKeyValue()); await third.login("g@scuola.it", GOOD);
    await api.revokeOtherSessions(); expect(await third.me()).toBeNull(); expect((await api.listSessions()).length).toBe(1);
    await api.signOut(); expect(await api.me()).toBeNull();
  });
  it("una sessione modificata a mano (versione o id falsi) non vale", async () => {
    const { api, session } = mk();
    await api.register("h@scuola.it", GOOD, "centrale", true); await api.verifyEmail(tokenOf(api, "verifica")); await api.login("h@scuola.it", GOOD);
    const raw = JSON.parse(session.getItem("cav-pulse:demo:session")!);
    session.setItem("cav-pulse:demo:session", JSON.stringify({ ...raw, sid: "inventato" })); expect(await api.me()).toBeNull();
    session.setItem("cav-pulse:demo:session", JSON.stringify({ ...raw, aal: "aal2", sv: 99 })); expect(await api.me()).toBeNull();
    session.setItem("cav-pulse:demo:session", JSON.stringify({ ...raw, aal: "demo" })); // in produzione le sessioni "demo" non esistono
    expect(await api.me()).not.toBeNull(); // vale solo perché i test girano in modalità test (IS_TEST)
  });
});
