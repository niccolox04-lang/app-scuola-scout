# CAV-Pulse

Piattaforma di partecipazione per gli studenti del Liceo Classico e Musicale Cavour: **segnalazione → problema riconosciuto → proposta → iniziativa → risultato**.
Nuova app della CAV Suite (React + TypeScript + Vite, come Materials e Classics; tema indaco con titoli Cinzel e testi Nunito).

> **Stato: prototipo locale per revisione.** Nessun deploy, nessun Supabase, nessun dato reale. L'accesso è **simulato** e non è autenticazione sicura. Le bozze legali non sono definitive.

## Avvio

```powershell
npm install
npm run dev        # http://localhost:5188
npm run check      # typecheck + test + build
```

Profili di prova nella schermata di accesso: studente (×2), moderatore, referente, amministratore. "Regole e privacy → Ripristina dati dimostrativi" riporta tutto allo stato iniziale. I dati stanno in `localStorage` con chiave `cav-pulse:demo:*`.

## Struttura

| Cartella | Contenuto |
|---|---|
| `src/domain` | tipi, permessi, macchina a stati, validazione, controlli sul testo, somiglianza, controlli sulle immagini (nessuna dipendenza da React) |
| `src/services` | le "operazioni lato server": verificano ruolo e proprietà **a ogni chiamata**, scrivono registro e cronologia |
| `src/api` | `LocalApi` (provider locale) e punto di scelta del provider; `SupabaseApi` andrà qui |
| `src/data` | repository locale transazionale e dati dimostrativi inventati |
| `src/ai` | assistente facoltativo: provider locale deterministico, protezioni da prompt injection |
| `src/ui` | interfaccia (nessuna logica di autorizzazione: usa solo ciò che le viste restituiscono) |
| `supabase/migrations` | schema PostgreSQL con RLS, **non applicato**, verificato in locale con PGlite |
| `docs` | architettura, sicurezza, documenti legali preliminari, stato dei lavori |

Leggi `docs/STATO.md` per l'elenco preciso di ciò che è fatto e di ciò che manca, e `docs/ARCHITETTURA.md` per il passaggio a Supabase.
