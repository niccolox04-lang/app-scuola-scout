// Logica della pulizia orfani, separata dall'ambiente per poterla provare con un backend simulato.
export type Orfano = { percorso: string; dimensione: number };
export type Deps = {
  orfani: () => Promise<Orfano[]>;                         // file senza record, piu' vecchi di 7 giorni (materiali_orfani)
  conteggio: () => Promise<{ oggetti: number }>;
  haRecord: (percorso: string) => Promise<boolean>;        // ricontrollo immediato sul database
  rimuovi: (percorso: string) => Promise<{ ok: boolean; stato: number }>; // API Storage (il delete SQL e' vietato)
  log: (azione: string, percorso: string | null, dim: number, esito: "ok" | "errore", dettaglio: string) => Promise<void>;
};
export const MAX_PER_ESECUZIONE = 100;
export const SOGLIA_ANOMALIA = 0.25; // se gli orfani sono oltre il 25% dei file (e oltre 20) qualcosa non va: ci si ferma

export type Rapporto = { esegui: boolean; individuati: number; esaminati: number; rimossi: number; saltati: number; errori: number; byte_liberati: number; rimasti: number; interrotto?: string };

export async function eseguiPulizia(d: Deps, esegui: boolean, forza = false): Promise<Rapporto> {
  const orfani = await d.orfani();
  const rap: Rapporto = { esegui, individuati: orfani.length, esaminati: 0, rimossi: 0, saltati: 0, errori: 0, byte_liberati: 0, rimasti: 0 };
  if (esegui && !forza) {
    const { oggetti } = await d.conteggio();
    if (orfani.length > 20 && orfani.length > oggetti * SOGLIA_ANOMALIA) {
      rap.interrotto = "anomalia: troppi orfani rispetto ai file totali, nessuna cancellazione (verificare il database e rilanciare con forza=1 solo se corretto)";
      await d.log("interrotto", null, 0, "errore", rap.interrotto);
      return rap;
    }
  }
  const lotto = orfani.slice(0, MAX_PER_ESECUZIONE);
  rap.rimasti = Math.max(0, orfani.length - lotto.length);
  for (const o of lotto) {
    rap.esaminati++;
    try {
      // una situazione temporaneamente incoerente salva il file: se un record esiste ORA, non si tocca
      if (await d.haRecord(o.percorso)) { rap.saltati++; await d.log("saltato", o.percorso, o.dimensione, "ok", "record presente"); continue; }
      if (!esegui) { await d.log("individuato", o.percorso, o.dimensione, "ok", "prova a secco"); continue; }
      const x = await d.rimuovi(o.percorso);
      if (!x.ok && x.stato !== 404) throw new Error("storage " + x.stato);
      rap.rimossi++; rap.byte_liberati += o.dimensione;
      await d.log("rimosso", o.percorso, o.dimensione, "ok", "");
    } catch (e) {
      rap.errori++;
      await d.log("rimosso", o.percorso, o.dimensione, "errore", String((e as Error).message)).catch(() => undefined);
    }
  }
  return rap;
}
