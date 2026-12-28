// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocalApi } from "../src/api/localApi";
import { createLocalStore, memoryKeyValue } from "../src/data/store";
import { App } from "../src/ui/App";

afterEach(() => { cleanup(); location.hash = ""; });
const mount = () => { const api = new LocalApi(createLocalStore(memoryKeyValue()), memoryKeyValue(), Date.now, memoryKeyValue(), 1000); render(<App api={api} />); return api; };
const type = (label: string | RegExp, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

describe("registrazione, conferma, accesso, recupero (interfaccia)", () => {
  it("registrazione con errori chiari, poi conferma email e accesso", async () => {
    const api = mount();
    location.hash = "#/registrati";
    await screen.findByText("Crea il tuo account");
    fireEvent.click(screen.getByRole("button", { name: "Crea account" }));
    expect(await screen.findByText("Scegli la tua sede.")).toBeTruthy();
    expect(screen.getByText("Conferma di aver letto informativa e regole.")).toBeTruthy();
    type("Email", "nuova@scuola.it"); fireEvent.change(document.getElementById("r-pw")!, { target: { value: "corta" } }); fireEvent.change(document.getElementById("r-pw2")!, { target: { value: "corta" } });
    fireEvent.change(screen.getByLabelText("Sede"), { target: { value: "centrale" } }); fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Crea account" }));
    expect(await screen.findByText("Usa almeno 12 caratteri.", { selector: ".error" })).toBeTruthy();
    const ok = "cavallo batteria graffetta nuvola";
    fireEvent.change(document.getElementById("r-pw")!, { target: { value: ok } }); fireEvent.change(document.getElementById("r-pw2")!, { target: { value: ok } });
    fireEvent.click(screen.getByRole("button", { name: "Crea account" }));
    await screen.findByText("Controlla la tua email");
    const link = api.mailbox().find((m) => m.link)!.link!;
    location.hash = link;
    await screen.findByText("Email confermata");
    location.hash = "#/accedi";
    await screen.findByText("Accedi", { selector: "h1" });
    type("Email", "nuova@scuola.it"); fireEvent.change(document.getElementById("l-pw")!, { target: { value: ok } });
    fireEvent.click(screen.getByRole("button", { name: "Accedi" }));
    await screen.findByText(/Problemi emergenti/);
    expect(screen.getByText("Account e sicurezza")).toBeTruthy();
  });

  it("accesso errato: messaggio generico, e recupero password senza rivelare se l'account esiste", async () => {
    const api = mount();
    await screen.findByText("Accedi", { selector: "h1" });
    type("Email", "nessuno@scuola.it"); fireEvent.change(document.getElementById("l-pw")!, { target: { value: "sbagliata-sbagliata" } });
    fireEvent.click(screen.getByRole("button", { name: "Accedi" }));
    expect(await screen.findByText("Email o password non corretti.")).toBeTruthy();
    location.hash = "#/password-dimenticata";
    await screen.findByText("Password dimenticata", { selector: "h1" });
    type("Email", "nessuno@scuola.it"); fireEvent.click(screen.getByRole("button", { name: "Invia il collegamento" }));
    expect(await screen.findByText(/Se esiste un account/)).toBeTruthy();
    expect(api.mailbox().length).toBe(0);
  });

  it("le pagine legali e di sicurezza sono raggiungibili senza account e segnalano i campi da confermare", async () => {
    mount();
    for (const [h, t] of [["#/legale/privacy", "Informativa sulla privacy"], ["#/legale/minori", /studenti minorenni/], ["#/legale/termini", /Regole di partecipazione/], ["#/legale/cookie", /Cookie e archiviazione/], ["#/sicurezza", "Sicurezza"]] as const) {
      location.hash = h; await screen.findByRole("heading", { level: 1, name: t });
      expect(screen.getByText(/Testo non ancora approvato/)).toBeTruthy();
      expect(document.querySelectorAll(".tbc").length).toBeGreaterThan(0);
    }
    expect(await screen.findByText(/Non c'è ancora stato un collaudo indipendente/)).toBeTruthy();
  });

  it("il personale configura il secondo fattore al primo accesso reale", async () => {
    const api = mount();
    await screen.findByText("Accedi", { selector: "h1" });
    type("Email", "admin@demo.cavpulse.invalid"); fireEvent.change(document.getElementById("l-pw")!, { target: { value: "Demo-Cavour-2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Accedi" }));
    await screen.findByText("Configura la verifica in due passaggi");
    expect(await api.me()).toBeNull();
    fireEvent.click(screen.getByText("Solo ambiente dimostrativo"));
    fireEvent.click(await screen.findByRole("button", { name: "Mostra il codice di prova" }));
    const code = await waitFor(() => { const c = document.querySelector("details.demobox code.secret"); if (!c) throw new Error("no"); return c.textContent!; });
    fireEvent.change(screen.getByLabelText(/Codice a 6 cifre/), { target: { value: code } });
    fireEvent.click(screen.getByRole("button", { name: "Attiva" }));
    await screen.findByText("Secondo fattore attivo");
    fireEvent.click(screen.getByRole("checkbox")); fireEvent.click(screen.getByRole("button", { name: "Continua" }));
    await screen.findByText(/Problemi emergenti/);
    expect((await api.me())?.role).toBe("admin");
  });
});
