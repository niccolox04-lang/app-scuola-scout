// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocalApi } from "../src/api/localApi";
import { createLocalStore, memoryKeyValue } from "../src/data/store";
import { App } from "../src/ui/App";
import { DEMO } from "../src/data/seed";

const mount = async (id?: string) => { const api = new LocalApi(createLocalStore(memoryKeyValue()), memoryKeyValue(), Date.now, memoryKeyValue(), 1000); if (id) await api.devSignIn(id); return render(<App api={api} />); };
afterEach(() => { cleanup(); location.hash = ""; });

describe("interfaccia", () => {
  it("l'accesso dichiara che è simulato e non sicuro", async () => {
    await mount();
    expect(await screen.findByText(/Ambiente dimostrativo\./)).toBeTruthy();
    expect(screen.getByText(/non è sicuro e non va usato con dati reali/i)).toBeTruthy();
  });
  it("studente: panoramica, navigazione, nessuna voce Gestione, area gestione negata", async () => {
    await mount(DEMO.studente);
    expect(await screen.findByText(/Problemi emergenti/)).toBeTruthy();
    expect(screen.queryByText("Gestione")).toBeNull();
    location.hash = "#/gestione";
    expect(await screen.findByText(/Area riservata/)).toBeTruthy();
    location.hash = "#/proposte";
    expect(await screen.findByText(/Mappare la temperatura/)).toBeTruthy();
  });
  it("studente: il modulo segnalazione mostra gli errori di validazione sul campo", async () => {
    await mount(DEMO.studente);
    await screen.findByText(/Problemi emergenti/);
    location.hash = "#/segnalazioni/nuova";
    fireEvent.click(await screen.findByText("Invia alla moderazione"));
    expect(await screen.findByText(/Titolo: almeno 8 caratteri/)).toBeTruthy();
  });
  it("moderatore: vede la gestione e la coda; non vede la scheda utenti", async () => {
    await mount(DEMO.moderatore);
    await screen.findByText(/Problemi emergenti/);
    location.hash = "#/gestione";
    expect(await screen.findByText(/Segnalazioni da controllare/)).toBeTruthy();
    expect(screen.queryByText("Utenti e ruoli")).toBeNull();
  });
  it("stato vuoto: filtro senza risultati", async () => {
    await mount(DEMO.studente);
    await screen.findByText(/Problemi emergenti/);
    location.hash = "#/proposte";
    await screen.findByText(/Idee concrete per migliorare/);
    const box = await screen.findByLabelText("Cerca");
    fireEvent.change(box, { target: { value: "zzzzqqq" } });
    await waitFor(() => expect(screen.getByText("Nessuna proposta")).toBeTruthy(), { timeout: 4000 });
  });
});
