// Test UNITARI (nessuna rete) della ricerca e dei filtri della Biblioteca. Esecuzione: npm run test:filtri
import { filtra, conteggi, filtriAttivi, FILTRI_VUOTI, type Filtri } from "../src/lib/filtri.ts";
import type { Material } from "../src/lib/types.ts";

let ok = 0, ko = 0;
const t = (nome: string, cond: boolean, extra = "") => { cond ? ok++ : ko++; console.log((cond ? "PASS " : "FAIL ") + nome + (extra ? " — " + extra : "")); };

const ADESSO = Date.parse("2026-12-10T10:00:00Z");
const giorni = (n: number) => new Date(ADESSO - n * 86400000).toISOString();
let n = 0;
const mk = (o: Partial<Material>): Material => ({
  id: `m${++n}`, owner_id: "u1", titolo: "T", descrizione: "", materia: "Latino", tag: [], visibilita: "classe", sezione: "2A",
  file_path: "p", file_nome: "f.pdf", mime: "application/pdf", dimensione: 1, versione: 1, download_count: 0, nascosto: false,
  in_evidenza: false, created_at: giorni(1), updated_at: giorni(1), voto_medio: 0, voti_count: 0, commenti_count: 0, ...o,
});
const items: Material[] = [
  mk({ id: "a", titolo: "Appunti sintassi", materia: "Latino", tag: ["sintassi", "seconda"], created_at: giorni(2), sezione: "2A" }),
  mk({ id: "b", titolo: "Versioni Cesare", materia: "Latino", tag: ["cesare"], mime: "image/png", file_nome: "v.png", created_at: giorni(40), sezione: "3B", visibilita: "istituto" }),
  mk({ id: "c", titolo: "Epica greca", materia: "Greco", tag: ["epica"], created_at: giorni(3), sezione: "2A", owner_id: "u2" }),
  mk({ id: "d", titolo: "Limiti e derivate", materia: "Matematica", tag: ["analisi"], created_at: giorni(400), sezione: "5C", download_count: 9, voto_medio: 4.5 }),
  mk({ id: "e", titolo: "Àncora città", materia: "Italiano", tag: [], descrizione: "Poesia e città", created_at: giorni(5), in_evidenza: true }),
];
const c = { uid: "u1", favIds: new Set(["c"]), adesso: ADESSO };
const F = (o: Partial<Filtri>): Filtri => ({ ...FILTRI_VUOTI, ...o });
const ids = (f: Filtri, o: "recenti" | "voto" | "download" = "recenti") => filtra(items, f, c, o).map((m) => m.id).join(",");

t("nessun filtro: tutti, in evidenza in cima, poi i piu' recenti", ids(F({})) === "e,a,c,b,d", ids(F({})));
t("filtro materia: solo quella materia", ids(F({ materia: "Latino" })) === "a,b");
t("materia senza materiali: elenco vuoto", ids(F({ materia: "Fisica" })) === "");
t("filtri combinati materia + tipo", ids(F({ materia: "Latino", tipo: "pdf" })) === "a");
t("filtri combinati materia + tipo + sezione", ids(F({ materia: "Latino", tipo: "image", sezione: "3B" })) === "b");
t("combinazione incompatibile: vuoto", ids(F({ materia: "Greco", tipo: "image" })) === "");
t("ricerca testuale + materia", ids(F({ q: "cesare", materia: "Latino" })) === "b");
t("ricerca testuale + materia diversa: vuoto", ids(F({ q: "cesare", materia: "Greco" })) === "");
t("ricerca senza accenti e maiuscole", ids(F({ q: "ANCORA citta" })) === "e");
t("ricerca su piu' parole: tutte devono comparire", ids(F({ q: "appunti sintassi" })) === "a" && ids(F({ q: "appunti epica" })) === "");
t("filtro argomento (tag)", ids(F({ argomento: "epica" })) === "c");
t("filtro periodo 7 giorni", ids(F({ periodo: "7" })) === "e,a,c");
t("filtro periodo 30 + materia", ids(F({ periodo: "30", materia: "Latino" })) === "a");
t("ambito 'miei'", ids(F({ scope: "miei" })) === "e,a,b,d");
t("ambito 'preferiti'", ids(F({ scope: "preferiti" })) === "c");
t("ambito 'istituto' + materia", ids(F({ scope: "istituto", materia: "Latino" })) === "b");
t("ordine per voto", ids(F({}), "voto").startsWith("e,d"), ids(F({}), "voto"));
t("ordine per download", ids(F({}), "download").startsWith("e,d"), ids(F({}), "download"));
t("nessun duplicato anche con dati ripetuti", filtra([...items, ...items], F({}), c, "recenti").length === items.length);
t("reset: filtri vuoti riportano tutti i risultati", ids(FILTRI_VUOTI) === ids(F({})) && filtra(items, FILTRI_VUOTI, c, "recenti").length === 5);

const cm = conteggi(items, F({ materia: "Greco", tipo: "pdf" }), c, "materia");
t("conteggi materia ignorano la materia scelta ma rispettano gli altri filtri", cm.get("Latino") === 1 && cm.get("Greco") === 1 && !cm.has("Fisica"), JSON.stringify([...cm]));
const ct = conteggi(items, F({ materia: "Latino" }), c, "tipo");
t("conteggi tipo rispettano la materia", ct.get("pdf") === 1 && ct.get("image") === 1 && !ct.has("text"));
t("conteggi argomento", conteggi(items, F({ materia: "Latino" }), c, "argomento").get("cesare") === 1);
t("filtriAttivi conta i filtri", filtriAttivi(F({ materia: "Latino", q: " x ", periodo: "7" })) === 3 && filtriAttivi(FILTRI_VUOTI) === 0);

// dati come nel database reale: sezione = lettera, istituto => sezione nulla
const reali: Material[] = [
  mk({ id: "r1", visibilita: "classe", sezione: "A" }), mk({ id: "r2", visibilita: "classe", sezione: "B" }), mk({ id: "r3", visibilita: "istituto", sezione: null }),
];
const cr = { uid: "uX", favIds: new Set<string>(), adesso: ADESSO, sezione: "A" };
t("ambito 'Mia sezione': solo la mia lettera (anche per chi vede piu' sezioni)", filtra(reali, F({ scope: "sezione" }), cr, "recenti").map((m) => m.id).join() === "r1");
t("ambito 'Istituto': materiali con sezione nulla", filtra(reali, F({ scope: "istituto" }), cr, "recenti").map((m) => m.id).join() === "r3");
t("filtro sezione B: esclude i materiali d'istituto (sezione nulla)", filtra(reali, F({ sezione: "B" }), cr, "recenti").map((m) => m.id).join() === "r2");
t("conteggi sezione ignorano i nulli", conteggi(reali, F({}), cr, "sezione").size === 2);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
