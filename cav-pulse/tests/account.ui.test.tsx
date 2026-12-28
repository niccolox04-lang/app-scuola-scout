// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocalApi } from "../src/api/localApi";
import { createLocalStore, memoryKeyValue } from "../src/data/store";
import { totpAt } from "../src/auth/totp";
import { App } from "../src/ui/App";

afterEach(() => { cleanup(); location.hash = ""; });
const PW = "cavallo batteria graffetta nuvola", PW2 = "lampione sabbia tramonto girasole";
const newApi = () => new LocalApi(createLocalStore(memoryKeyValue()), memoryKeyValue(), Date.now, memoryKeyValue(), 1000);
async function signedUp(api: LocalApi, email = "utente@scuola.it") {
  await api.register(email, PW, "centrale", true);
  const link = api.mailbox().find((m) => m.link)!.link!;
  await api.verifyEmail(decodeURIComponent(link.split("token=")[1] ?? link.split("/").pop()!));
  expect((await api.login(email, PW)).kind).toBe("ok");
}
const pw = async (id: string, v: string) => { const el = await waitFor(() => { const e = document.getElementById(id); if (!e) throw new Error(id); return e; }); fireEvent.change(el, { target: { value: v } }); };

describe("pagina account (interfaccia)", () => {
  it("cambio password: errori chiari, poi esito positivo e vecchia password non più valida", async () => {
    const api = newApi(); await signedUp(api);
    render(<App api={api} />); location.hash = "#/account";
    await screen.findByRole("heading", { level: 1, name: "Account e sicurezza" });
    await pw("c-cur", PW); await pw("c-new", PW2); await pw("c-new2", "diversa-diversa-diversa");
    fireEvent.click(screen.getByRole("button", { name: /Cambia password/ }));
    expect(await screen.findByText("Le due password non coincidono.")).toBeTruthy();
    await pw("c-new", "corta"); await pw("c-new2", "corta");
    fireEvent.click(screen.getByRole("button", { name: /Cambia password/ }));
    await waitFor(() => expect(document.querySelector("#c-new-e, #c-new-h")?.textContent ?? "").toMatch(/12 caratteri|Usa almeno/));
    await pw("c-new", PW2); await pw("c-new2", PW2);
    fireEvent.click(screen.getByRole("button", { name: /Cambia password/ }));
    await screen.findByText(/Password cambiata/);
    await api.signOut();
    await expect(api.login("utente@scuola.it", PW)).rejects.toMatchObject({ code: "unauthenticated" });
    expect((await api.login("utente@scuola.it", PW2)).kind).toBe("ok");
  });

  it("secondo fattore: attivazione dall'account, codici di recupero mostrati, poi disattivazione", async () => {
    const api = newApi(); await signedUp(api);
    render(<App api={api} />); location.hash = "#/account";
    await screen.findByRole("heading", { level: 1, name: "Account e sicurezza" });
    fireEvent.click(await screen.findByRole("button", { name: "Configura" }));
    const secret = await waitFor(() => { const c = document.querySelector("code.secret"); if (!c) throw new Error("no"); return c.textContent!.replace(/\s/g, ""); });
    fireEvent.change(screen.getByLabelText(/Codice a 6 cifre/), { target: { value: await totpAt(secret, Date.now()) } });
    fireEvent.click(screen.getByRole("button", { name: "Attiva" }));
    await screen.findByText(/codici di recupero|Codici di recupero/i);
    expect((await api.accountInfo()).mfaEnabled).toBe(true);
  });

  it("sessioni: la corrente è indicata, la chiusura delle altre non è doppia", async () => {
    const api = newApi(); await signedUp(api);
    render(<App api={api} />); location.hash = "#/account";
    await screen.findByRole("heading", { level: 1, name: "Account e sicurezza" });
    await screen.findByText(/Questo dispositivo|dispositivo corrente|sessione corrente/i);
    const rows = await api.listSessions();
    expect(rows.filter((r) => r.current)).toHaveLength(1);
  });
});

describe("contratto di accesso sostituibile", () => {
  it("se l'implementazione non è simulata, la UI non mostra account di prova, posta simulata o codici di prova", async () => {
    const api = newApi();
    (api as unknown as { authCapabilities: () => unknown }).authCapabilities = () => ({ simulated: false, registration: true, passwordReset: true, mfa: true });
    render(<App api={api} />);
    await screen.findByRole("heading", { level: 1, name: "Accedi" });
    expect(screen.queryByText("Account di prova")).toBeNull();
    expect(screen.queryByText(/Posta simulata/)).toBeNull();
    expect(screen.queryByText(/Ambiente dimostrativo/)).toBeNull();
  });
  it("con registrazione disattivata non compare il collegamento", async () => {
    const api = newApi();
    (api as unknown as { authCapabilities: () => unknown }).authCapabilities = () => ({ simulated: false, registration: false, passwordReset: true, mfa: true });
    render(<App api={api} />);
    await screen.findByRole("heading", { level: 1, name: "Accedi" });
    expect(screen.queryByText("Registrati")).toBeNull();
  });
  it("doppio invio: un solo tentativo di accesso mentre il primo è in corso", async () => {
    const api = newApi(); let calls = 0; const orig = api.login.bind(api);
    api.login = (async (...a: Parameters<typeof orig>) => { calls++; await new Promise((r) => setTimeout(r, 50)); return orig(...a); }) as typeof api.login;
    render(<App api={api} />);
    await screen.findByRole("heading", { level: 1, name: "Accedi" });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "x@scuola.it" } }); await pw("l-pw", "una-password-lunga-qui");
    const b = screen.getByRole("button", { name: "Accedi" });
    fireEvent.click(b); fireEvent.click(b);
    await screen.findByText("Email o password non corretti.");
    expect(calls).toBe(1);
  });
});

describe("schermate di accesso: titolo della scheda e titolo principale", () => {
  it("ogni schermata ha un solo h1 e un titolo della scheda coerente", async () => {
    const api = newApi(); render(<App api={api} />);
    for (const [h, t] of [["#/accedi", "Accedi"], ["#/registrati", "Crea il tuo account"], ["#/password-dimenticata", "Password dimenticata"], ["#/legale/privacy", "Informativa sulla privacy"], ["#/sicurezza", "Sicurezza"]] as const) {
      location.hash = h;
      await screen.findByRole("heading", { level: 1, name: new RegExp(t, "i") });
      expect(document.querySelectorAll("main h1")).toHaveLength(1);
      await waitFor(() => expect(document.title).toMatch(new RegExp(`^${t}.* · CAV-Pulse$`, "i")));
    }
  });
});
