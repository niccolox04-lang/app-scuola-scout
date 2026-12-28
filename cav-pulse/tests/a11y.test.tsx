// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocalApi } from "../src/api/localApi";
import { createLocalStore, memoryKeyValue } from "../src/data/store";
import { App } from "../src/ui/App";
import { DEMO } from "../src/data/seed";

const css = readFileSync("src/styles.css", "utf8");
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1];

describe("contrasto dei colori (WCAG AA ≥ 4.5:1)", () => {
  it("pillole e avvisi: testo su sfondo", () => {
    const rules = [...css.matchAll(/\.(pill(?:\.\w+)?|alert\.\w+|btn\.pink)\s*\{[^}]*?background:\s*(#[0-9a-fA-F]{6})[^}]*?color:\s*(#[0-9a-fA-F]{6})/g)];
    expect(rules.length).toBeGreaterThanOrEqual(8);
    for (const [, name, bg, fg] of rules) expect(ratio(fg, bg), name).toBeGreaterThanOrEqual(4.5);
  });
  it("testi di base sui punti più chiari dello sfondo e sui pannelli", () => {
    for (const bg of ["#3a14a8", "#2c1190", "#3f0c5a", "#140a3c"])
      for (const fg of [token("text"), token("muted"), token("faint"), token("yellow"), token("mint")]) expect(ratio(fg, bg), `${fg} su ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it("pulsante principale giallo e campi di testo", () => {
    expect(ratio("#140a3c", token("yellow"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#ffffff", "#0d0630")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("contrasto del tema chiaro e dei nuovi elementi", () => {
  const light = /\[data-theme="light"\]\s*\{([^}]*)\}/.exec(css)![1];
  const lt = (name: string) => new RegExp("--" + name + ":\\s*(#[0-9a-fA-F]{6})").exec(light)![1];
  it("testi su tutte le superfici chiare (≥ 4.5:1)", () => {
    for (const bg of ["#ffffff", "#f7f3ff", "#f4efff", "#f6f2ff", "#ece6ff", "#fff0f7"])
      for (const k of ["text", "muted", "faint", "hd", "accent-text", "nav-fg"]) expect(ratio(lt(k), bg), `${k} su ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it("anello del focus visibile (≥ 3:1) su entrambi i temi", () => {
    const ring = /\[data-theme="light"\]\s*:focus-visible\s*\{\s*outline-color:\s*(#[0-9a-fA-F]{6})/.exec(css);
    expect(ring, "regola del focus per il tema chiaro mancante").toBeTruthy();
    for (const bg of ["#ffffff", "#f7f3ff", "#ece6ff", "#fff0f7"]) expect(ratio(ring![1], bg), `focus chiaro su ${bg}`).toBeGreaterThanOrEqual(3);
    for (const bg of ["#140a3c", "#0d0630", "#2c1190", "#3a14a8"]) expect(ratio(token("mint"), bg), `focus scuro su ${bg}`).toBeGreaterThanOrEqual(3);
  });
  it("tema scuro: testo di accento e navigazione su sfondi scuri e sul pannello laterale", () => {
    for (const bg of ["#140a3c", "#0d0630", "#2c1190", "#1a0e5a"]) for (const k of ["accent-text", "nav-fg", "hd"]) expect(ratio(token(k), bg), `${k} su ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
  it("elementi con colori propri: pulsante attivo del selettore, voce attiva, link nelle caselle di avviso", () => {
    expect(ratio("#140a3c", token("yellow"))).toBeGreaterThanOrEqual(4.5); // .seg button[aria-pressed], .toc a[aria-current]
    expect(ratio("#ffffff", "#4b22cf")).toBeGreaterThanOrEqual(4.5);       // tema chiaro: stesso, invertito
    expect(ratio("#ffe9a0", "#5a4300")).toBeGreaterThanOrEqual(4.5);       // .tbc "DA CONFERMARE"
    expect(ratio("#06241d", "#2ef2c0")).toBeGreaterThanOrEqual(4.5);       // icona statistica menta
  });
});

afterEach(() => { cleanup(); location.hash = ""; });

const mountAs = async (id: string) => { const api = new LocalApi(createLocalStore(memoryKeyValue()), memoryKeyValue(), Date.now, memoryKeyValue(), 1000); await api.devSignIn(id); render(<App api={api} />); };
const names = (el: Element) => el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || el.closest("label")?.textContent || el.textContent?.trim();

describe("accessibilità strutturale", () => {
  for (const [who, page] of [["Studente demo Aurora", "#/"], ["Studente demo Aurora", "#/segnalazioni/nuova"], ["Studente demo Aurora", "#/proposte/nuova"], ["Studente demo Aurora", "#/proposte/p-clima"], ["Studente demo Aurora", "#/info"], ["Studente demo Aurora", "#/problemi"], ["Studente demo Aurora", "#/problemi/g-clima"], ["Studente demo Aurora", "#/proposte"], ["Studente demo Aurora", "#/iniziative"], ["Studente demo Aurora", "#/risultati"], ["Studente demo Aurora", "#/mie"], ["Studente demo Aurora", "#/account"], ["Studente demo Aurora", "#/gestione"], ["Studente demo Aurora", "#/pagina-che-non-esiste"], ["Amministrazione demo", "#/segnalazioni/nuova"], ["Amministrazione demo", "#/gestione"]] as const) {
    it(`${who} · ${page}: campi con etichetta, pulsanti con nome, immagini con alt, un solo h1`, async () => {
      await mountAs(who === "Studente demo Aurora" ? DEMO.studente : DEMO.admin);
      await screen.findByText(/Panoramica|Problemi emergenti/);
      location.hash = page;
      await new Promise((r) => setTimeout(r, 400));
      const main = document.querySelector("main")!;
      expect(document.querySelector('a[href="#main"]')).toBeTruthy(); // collegamento "vai al contenuto"
      expect(main.querySelectorAll("h1").length).toBe(1);
      expect(document.title).toMatch(/ · CAV-Pulse$/);
      for (const c of main.querySelectorAll("input:not([type=hidden]), select, textarea")) expect(names(c), c.outerHTML.slice(0, 80)).toBeTruthy();
      for (const b of main.querySelectorAll("button")) expect(names(b), b.outerHTML.slice(0, 80)).toBeTruthy();
      for (const i of main.querySelectorAll("img")) expect(i.getAttribute("alt")).toBeTruthy();
    });
  }
  it("le finestre di dialogo hanno ruolo, etichetta e si chiudono con Esc", async () => {
    await mountAs(DEMO.studente);
    await screen.findByText(/Problemi emergenti/);
    location.hash = "#/info";
    fireEvent.click(await screen.findByText("Ripristina dati dimostrativi"));
    const d = await screen.findByRole("dialog");
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(d.getAttribute("aria-labelledby")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
