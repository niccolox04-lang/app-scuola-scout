import { afterEach, describe, expect, it, vi } from "vitest";
import { localProvider, runAi, buildSafePrompt } from "../src/ai/ai";
import { compare, findSimilar, suggestClusters, stem, tokens, SIMILARITY_THRESHOLD, type Comparable } from "../src/domain/similarity";
import { TOPICS } from "../src/domain/labels";
import { DEMO } from "../src/data/seed";
import { makeApi } from "./helpers";

const item = (id: string, title: string, description: string, over: Partial<Comparable> = {}): Comparable => ({ id, title, description, category: "ambienti", sede: "centrale", topic: "Aule", ...over });
afterEach(() => vi.unstubAllGlobals());

describe("IA locale · similarità e aggregazione (regole, nessun modello)", () => {
  it("normalizza le parole in modo stabile", () => {
    expect(stem("riscaldamento")).toBe(stem("riscaldamenti"));
    expect(tokens("Il riscaldamento NON funziona, è rotto")).toContain(stem("riscaldamento"));
    expect(tokens("il la di che")).toEqual([]);
  });
  it("testi sullo stesso problema superano la soglia; testi diversi no", () => {
    const a = item("a", "Aula studio fredda", "Il riscaldamento dell'aula studio non funziona al mattino", { topic: "Riscaldamento e aria" });
    const b = item("b", "Riscaldamento debole in aula studio", "Al mattino nell'aula studio fa freddo, i termosifoni sono spenti", { topic: "Riscaldamento e aria" });
    const c = item("c", "Distributore guasto", "Il distributore di merende al piano terra ruba le monete", { category: "servizi", topic: "Distributori e ristoro" });
    expect(compare(a, b).score).toBeGreaterThanOrEqual(SIMILARITY_THRESHOLD);
    expect(compare(a, c).score).toBeLessThan(SIMILARITY_THRESHOLD);
    expect(compare(a, b)).toEqual(compare(a, b)); // deterministico
  });
  it("sedi diverse abbassano il punteggio e generano un avviso", () => {
    const a = item("a", "Bagno chiuso", "Il bagno al primo piano è chiuso da una settimana", { topic: "Bagni" });
    const b = item("b", "Bagno chiuso", "Il bagno al primo piano è chiuso da una settimana", { topic: "Bagni", sede: "succursale" });
    expect(compare(a, b).warnings.join(" ")).toMatch(/Sedi diverse/);
    expect(compare(a, b).score).toBeLessThan(compare(a, { ...a, id: "z" }).score);
  });
  it("lo stesso argomento senza parole in comune non basta", () => {
    expect(compare(item("a", "Sedie", "rotte"), item("b", "Lavagne", "sporche")).score).toBeLessThanOrEqual(0.2);
  });
  it("findSimilar esclude se stesso e ordina per punteggio; i gruppi non fanno catene", () => {
    const pool = [item("1", "Aula fredda", "riscaldamento aula studio spento al mattino"), item("2", "Riscaldamento aula studio", "al mattino l'aula studio è fredda, riscaldamento spento"), item("3", "Armadietti pochi", "gli armadietti vicino alla palestra non bastano", { topic: "Arredi" })];
    const r = findSimilar(pool[0], pool);
    expect(r.map((x) => x.item.id)).toEqual(["2"]);
    const groups = suggestClusters(pool);
    expect(groups).toHaveLength(1);
    expect(groups[0].seed.id).toBe("1");
  });
  it("la moderazione riceve suggerimenti ma nessun gruppo viene creato da sola", async () => {
    const { api } = makeApi();
    await api.devSignIn(DEMO.moderatore);
    const before = (await api.listGroups({})).length;
    await api.groupSuggestions();
    expect((await api.listGroups({})).length).toBe(before);
    await api.signOut();
    await api.devSignIn(DEMO.studente);
    await expect(api.groupSuggestions()).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("IA locale · testi (riformulazione, sintesi, bozza, idee)", () => {
  it("riformula in modo deterministico: maiuscole urlate, punteggiatura ripetuta, frasi complete", async () => {
    const out = await localProvider.rephrase("L'AULA è FREDDISSIMA!!! e non si può studiare   per niente");
    expect(out).not.toMatch(/!!|\s{2}/);
    expect(out).not.toMatch(/FREDDISSIMA/);
    expect(out).toMatch(/\.$/);
    expect(await localProvider.rephrase("L'AULA è FREDDISSIMA!!! e non si può studiare   per niente")).toBe(out);
  });
  it("riassume indicando che è automatica e va verificata; gestisce l'elenco vuoto", async () => {
    expect(await localProvider.summarize([])).toMatch(/Nessun testo/);
    const s = await localProvider.summarize(["Il riscaldamento è spento.", "Il riscaldamento non funziona al mattino."]);
    expect(s).toMatch(/Sintesi automatica di 2 testi/);
    expect(s).toMatch(/verificata da una persona/);
  });
  it("la bozza di proposta è marcata come da completare e non inventa fatti", async () => {
    const d = await localProvider.proposalDraft({ title: "Bagno chiuso", description: "Il bagno è chiuso. Da una settimana.", category: "ambienti" });
    expect(d.solution + d.benefits).toMatch(/Bozza da completare/);
    expect(d.problem).toContain("Bagno chiuso");
  });
  it("ogni argomento del catalogo ha idee dedicate (non solo quelle generiche)", async () => {
    const generic = await localProvider.suggestSolutions({ category: "ambienti", topic: "argomento-inesistente", texts: [] });
    for (const topics of Object.values(TOPICS)) for (const topic of topics) {
      const s = await localProvider.suggestSolutions({ category: "ambienti", topic, texts: [] });
      expect(s.length, topic).toBeGreaterThanOrEqual(2);
      expect(s.slice(0, 2), topic).not.toEqual(generic.slice(0, 2));
    }
  });
  it("dichiara di non uscire dal dispositivo e non esegue richieste di rete", async () => {
    const f = vi.fn(() => { throw new Error("rete vietata"); });
    vi.stubGlobal("fetch", f);
    const r = await runAi({ allowExternal: true, call: (p) => p.rephrase("Testo di prova abbastanza lungo.") });
    expect(r).toMatchObject({ source: "locale", fallback: false });
    expect(localProvider.external).toBe(false);
    expect(localProvider.name).toMatch(/nessun dato esce/);
    expect(f).not.toHaveBeenCalled();
  });
  it("un provider remoto non configurato non viene mai interpellato e il prompt oscura i dati personali", async () => {
    const remote = { ...localProvider, name: "remoto", external: true, rephrase: vi.fn(async () => "x") };
    const r = await runAi({ remote: null, allowExternal: true, call: (p) => p.rephrase("Testo di prova abbastanza lungo.") });
    expect(r.source).toBe("locale");
    expect(remote.rephrase).not.toHaveBeenCalled();
    const p = buildSafePrompt("riformula", "Scrivi a mario@x.it o chiama 333 123 4567");
    expect(p).not.toMatch(/mario@x\.it|333 123 4567/);
  });
});
