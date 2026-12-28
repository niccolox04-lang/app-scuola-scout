// STIME dei limiti gratuiti per provider. Valori da verificare sulle dashboard dei provider: cambiano spesso.
// rpd = richieste al giorno per chiave (null = non noto), rpm = richieste al minuto, note = avvertenze.
export type Quota = { rpd: number | null; rpm: number | null; note: string };
export const QUOTAS: Record<string, Quota> = {
  groq:       { rpd: 1000, rpm: 30, note: "varia per modello: i modelli piccoli hanno limiti più alti" },
  gemini:     { rpd: 250,  rpm: 10, note: "Flash; Flash-Lite ha limiti più alti" },
  openrouter: { rpd: 50,   rpm: 20, note: "50/giorno con meno di 10 $ di crediti; ~1000 con crediti" },
  cerebras:   { rpd: null, rpm: 30, note: "limite giornaliero in token" },
  mistral:    { rpd: null, rpm: 60, note: "piano sperimentale: limiti al secondo e mensili" },
  nvidia:     { rpd: null, rpm: 40, note: "crediti iniziali, poi limiti diversi" },
  cloudflare: { rpd: null, rpm: null, note: "circa 10.000 neuroni al giorno: il consumo dipende dal modello" },
  github:     { rpd: 150,  rpm: 15, note: "modelli più grandi, limiti indicativi" },
  cohere:     { rpd: null, rpm: 20, note: "trial: circa 1.000 chiamate al mese" },
  zai:        { rpd: null, rpm: null, note: "non verificato" },
  kilo:       { rpd: null, rpm: null, note: "non verificato" },
  agnes:      { rpd: null, rpm: null, note: "non verificato" },
  axforge:    { rpd: null, rpm: null, note: "non verificato" },
};
