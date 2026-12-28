/**
 * Predisposizione alla futura integrazione Supabase. Questo modulo SOLO controlla il formato dei valori:
 * non apre connessioni, non salva nulla, non è collegato al provider dati.
 */
export interface ConfigCheck { ok: boolean; level: "ok" | "avviso" | "errore"; message: string }

function jwtRole(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const json = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json) as { role?: string }).role ?? null;
  } catch { return null; }
}

export function checkSupabaseConfig(url: string, key: string): ConfigCheck[] {
  const out: ConfigCheck[] = [];
  const u = url.trim(), k = key.trim();
  if (!u) out.push({ ok: false, level: "errore", message: "Manca l'indirizzo del progetto." });
  else if (!/^https:\/\/[a-z0-9]{10,30}\.supabase\.co\/?$/.test(u)) out.push({ ok: false, level: "errore", message: "L'indirizzo deve essere del tipo https://<id-progetto>.supabase.co (solo HTTPS, nessun percorso)." });
  else out.push({ ok: true, level: "ok", message: "Formato dell'indirizzo corretto." });

  if (!k) out.push({ ok: false, level: "errore", message: "Manca la chiave pubblica." });
  else if (k.startsWith("sb_secret_") || jwtRole(k) === "service_role" || /service[_-]?role/i.test(k))
    out.push({ ok: false, level: "errore", message: "Questa è una chiave PRIVATA (service role). Non va mai inserita nel frontend: rifiutata." });
  else if (k.startsWith("sb_publishable_") || jwtRole(k) === "anon") out.push({ ok: true, level: "ok", message: "Chiave pubblica riconosciuta (sicura da includere nel frontend solo se le RLS sono attive)." });
  else out.push({ ok: false, level: "errore", message: "Formato della chiave non riconosciuto: serve una chiave pubblica (sb_publishable_… o anon)." });

  if (u && /leiulwaaexzixkiemamq/.test(u)) out.push({ ok: false, level: "avviso", message: "È il progetto delle altre app CAV Suite: usarlo con dati reali richiede decisioni su titolare e separazione dei dati (docs/legale)." });
  return out;
}

/** Stato reale della predisposizione. "verificato" significa provato in locale; nessuna voce è verificata su un servizio remoto. */
export const READINESS: { label: string; state: "locale" | "scritto" | "mancante"; note: string }[] = [
  { label: "Contratto PulseApi (tipo condiviso)", state: "locale", note: "src/api/localApi.ts: il compilatore lo impone a ogni implementazione" },
  { label: "Schema SQL, RLS e funzioni (migrazioni 0001-0007)", state: "locale", note: "provate su PostgreSQL locale (PGlite) con test di permessi, RLS, limiti, secondo fattore, conservazione" },
  { label: "SupabaseApi: accesso, registrazione, recupero, secondo fattore", state: "scritto", note: "scritto con un client iniettato; provato solo con un client finto, mai contro Supabase Auth" },
  { label: "SupabaseApi: scritture tramite funzioni SQL", state: "scritto", note: "eseguite su PostgreSQL locale con parametri nominati (tests/sql.adapter.test.ts): le operazioni di scrittura mappate sono accettate dal database; le risposte non sono mappate nei dati dell'interfaccia e nulla è provato su un server reale" },
  { label: "SupabaseApi: letture (elenchi, dettagli, panoramica)", state: "scritto", note: "funzioni SQL 0007 paginate e filtrate, provate su PostgreSQL locale con l'adattatore (tests/sql.reads, tests/sql.adapter); mai contro un progetto reale" },
  { label: "Storage privato e URL firmati per le immagini", state: "scritto", note: "adattatore provato solo con un client simulato; non ricodifica le immagini lato server e non è stato provato un caricamento reale" },
  { label: "Elenco dei dispositivi e chiusura di un singolo accesso", state: "mancante", note: "Supabase Auth non li offre ai client: si possono solo chiudere tutti gli altri accessi" },
  { label: "Codici di recupero del secondo fattore", state: "mancante", note: "Supabase non li prevede: serve una procedura con l'amministrazione" },
  { label: "Titolare del trattamento, DPO, accordi", state: "mancante", note: "decisioni della scuola: src/legal/config.ts e docs/legale" },
];
