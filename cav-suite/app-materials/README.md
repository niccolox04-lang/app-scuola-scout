# Cav Materials

Web app per gli studenti del Cavour: carica appunti e materiali, condividili con la tua sezione (A–H) o con tutto l'istituto.

## Struttura
- `src/` – frontend React + Vite (Netlify)
- `supabase/migrations/` – database, RLS, storage privato (001: chiavi AI, 002: materiali)
- `supabase/functions/` – `ai` (fallback su tutti i provider) e `keys` (chiavi personali cifrate)

## Avvio
1. Supabase: `supabase link --project-ref <ID>` poi `supabase db push`
2. Auth → Providers → Email: attiva "Confirm email". Auth → URL Configuration: imposta Site URL e Redirect URL con il dominio Netlify.
3. Edge Functions: `supabase secrets set --env-file .env` e `supabase functions deploy ai keys`
4. Frontend: `cp .env.example .env`, poi `npm install` e `npm run dev`
5. Netlify: collega il repo, imposta `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`

## Ruoli
- Gli studenti vedono i materiali della propria sezione e quelli istituto.
- Gli admin hanno `profiles.ruolo = 'admin'` (si imposta dalla SQL Editor). Vedono tutto, possono nascondere materiali e chiudere segnalazioni.
- Sezione e ruolo si cambiano solo dalla segreteria/SQL: lo studente non può modificarli.

## Da completare
- Eliminazione account (serve una Edge Function con service role)
- Anteprima Office e ricerca full-text
- Estrazione del testo dai PDF per il ripasso con l'AI
- Notifiche via mail per i nuovi materiali di sezione

## Versione 1.0
Vedi `SECURITY.md` per la checklist di configurazione obbligatoria prima del deploy.

## Novità della versione 0.2
- Eliminazione account (`supabase/functions/delete-account`): rimuove i file e poi l'utente.
- Pagine `#/privacy` e `#/termini` (da completare con titolare, fornitori AI e sede).
- Ripasso con l'AI anche per i PDF: il testo viene estratto nel browser con pdf.js.
- Anteprima dei .docx nel browser con mammoth.

## Deploy della nuova funzione
`supabase functions deploy delete-account`

## Migrazioni
Applicale in ordine: `001_user_api_keys.sql`, `002_materiali.sql`, `003_sicurezza_e_funzioni.sql`.

## Funzioni Edge
`supabase functions deploy ai keys delete-account export-data`

## Versione 1.5 (sicurezza)
- Migrazione `006_sicurezza_avanzata.sql`: MFA obbligatoria per lo staff, quote AI, limiti di caricamento, nomi minimizzati.
- Dopo il deploy: attiva la verifica in due passaggi dal profilo di ogni docente e admin.
- Controlli: `npm ci && npm audit && npm run build`.
