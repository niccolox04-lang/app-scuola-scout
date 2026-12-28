# Architettura

## Principio
L'interfaccia parla solo con `PulseApi` (`src/api/localApi.ts`). Oggi la implementa `LocalApi`, che si comporta come un server: risolve l'utente dalla sessione, applica i permessi, valida, salva in transazione. `SupabaseApi` (`src/api/supabaseApi.ts`) implementa la stessa interfaccia con un client iniettato (nessuna dipendenza `supabase-js`, nessuna credenziale) e chiama le RPC protette da RLS. `coverageOf()` elenca quali operazioni sono coperte; le altre sollevano `NotReadyError`. Non è mai collegata a un server reale.

```
UI (React)  →  PulseApi  →  LocalApi → services → Store (localStorage, transazionale)
                         ↘  SupabaseApi (completa, NON collegata) → RPC / RLS (supabase/migrations 0001-0007) · Auth · Storage
```

## Cosa è già "server-ready"
- **Permessi** (`domain/permissions.ts`) e **macchina a stati** (`domain/workflow.ts`) sono tabelle dichiarative; la migrazione ripete la stessa tabella (`pulse.transizioni`).
- **Viste** (`services/views.ts`): i DTO non contengono mai l'identificatore dell'autore, di chi sostiene o collabora. In SQL corrispondono alle viste `reports_public` e `groups_public` e alla funzione `support_count`.
- **Validazione**: `domain/validation.ts` e `contentSafety.ts` andranno duplicati lato server (Edge Function o vincoli CHECK + trigger); i CHECK di lunghezza sono già nello schema.

## Adattatore Supabase
- Letture: funzioni SQL 0007 che restituiscono la forma dei modelli dell'interfaccia; elenchi `{items,total}` con pagine da 100.
- Scritture: funzione SQL (autorizzazione nel database), poi rilettura del dato aggiornato.
- Immagini: `src/api/supabaseStorage.ts`, bucket privato, cartella per utente, URL firmati di 120 secondi; se l'associazione fallisce il file viene rimosso.
- Sessioni: `authCapabilities()` dice all'interfaccia cosa il provider offre (elenco, chiusura singola, codici di recupero).

## Modello dati (`supabase/migrations/0001_pulse_schema.sql`)
`profiles`, `reports`, `report_groups`, `proposals`, `proposal_support` (PK composta = un sostegno per persona), `initiatives`, `initiative_members`, `status_history`, `abuse_flags`, `moderation_actions`, `audit_logs` (append-only), `transizioni`. Il ruolo è una colonna di `profiles` (enum), non una tabella separata: una tabella `roles` non aggiungerebbe nulla in questa fase. La 0004 aggiunge modifica/invio bozza, ritiri, raggruppamento, fasi e attività delle iniziative, attivazione account ed esportazione dei propri dati; la 0006 aggiunge `approve_report_image` e riallinea `moderate_report` alla macchina a stati dell'app (presa in carico, risolta, ripristina, condizioni di stato); la 0005 crea il profilo alla registrazione con ruolo sempre `studente` (i metadati dell'utente non contano). Le migrazioni 0002 e 0003 aggiungono attività, aggiornamenti, immagini (bucket privato `pulse-images`), limiti di frequenza (`rate_check`), le RPC di tutte le operazioni e la conservazione. Dalla 0003 si scrive solo tramite RPC: niente INSERT diretti. La verifica in due passaggi (aal2) per i ruoli di gestione è imposta da `pulse.active_profile()`.

Verificato su PostgreSQL reale in locale (PGlite, `tests/sql.test.ts`): RLS attiva su ogni tabella, inserimento solo come se stessi, nessuna lettura di segnalazioni altrui, vista pubblica senza `author_id`, riservate mai pubblicabili (CHECK), un solo sostegno, transizioni per ruolo, registro immodificabile.

## Passi per Supabase (SOLO dopo autorizzazione esplicita)
1. Decidere titolare e ruoli privacy (docs/legale) e il progetto Supabase da usare; non riusare dati reali delle altre app.
2. Applicare 0001–0007 su un ramo/progetto di prova e rieseguire le prove SQL e dell'adattatore contro di esso.
3. Collegare l'accesso al login della suite (scambio di sessione come le altre app); i ruoli di gestione con MFA.
4. Bucket Storage **privato** per le immagini, URL firmati a scadenza breve, scansione/ricodifica lato server.
5. Edge Function per: controlli sul testo, limiti di frequenza, eventuale AI (le chiavi restano nei secret).
6. Fornire il client a `createApi`, impostare `VITE_DATA_PROVIDER=supabase`, rieseguire tutti i test contro il provider reale.
7. Netlify: `netlify.toml` è già predisposto (CSP, header); aggiungere il blocco d'accesso come le altre app.

## AI
`src/ai/ai.ts`: interfaccia `AiProvider`, provider locale deterministico (sempre disponibile), `runAi` con timeout e ripiego sul locale, `buildSafePrompt` (testo utente come dato, oscuramento dei dati personali), `validateAiOutput`. Nessuna chiave nel browser: un provider remoto passerebbe da un endpoint server. Non configurato.

## Accesso e sessione
`src/auth/*` e `LocalApi` simulano l'accesso (PBKDF2, TOTP, token, sessioni): **non è sicurezza reale**. La UI legge `api.authCapabilities()` per sapere cosa è disponibile; con Supabase Auth la stessa interfaccia verrà servita dal provider (conferma email, reset, MFA, sessioni) senza riscrivere le schermate. I codici di recupero e l'elenco sessioni dipendono dalle funzioni del provider e vanno rivalutati in quella fase. Dettagli e limiti: `docs/SICUREZZA.md`.
