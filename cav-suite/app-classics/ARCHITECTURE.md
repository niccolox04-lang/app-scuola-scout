# ARCHITECTURE
Frontend Vite+React+TS+Tailwind v4 (`src/`). Stato globale unico `State` in `src/store.ts`, persistito in localStorage (chiave `cav-classics:v1`).
Contenuti dati-driven: `src/content/data/*.json` (lezioni), `src/grammar/data/*.json` (tabelle), `src/discover/*.json` (etimologie, autori, missioni).
Moduli: Path/PathHub/Exam (apprendimento), GrammarLab (+Vocab, SyntaxTree), TranslationStudio (+ocr.ts, translate.ts), Discover (+MeterLab, Rhetoric), ProfilePanel/ErrorBook/HomeExtras, Tutor.
Motore metrico: `src/meter/scan.ts` (regole, testato).
## AI
Browser -> `/api/ai` (Netlify Function `netlify/functions/ai.ts`) -> `netlify/lib/router.ts` -> provider OpenAI-compatibili.
Router: classifica (fast/deep) -> slot (provider x chiave x modello) round-robin -> errore: cooldown per tipo (429 quota giornaliera 6h, 401/403 24h, 404 6h, 5xx 30s, timeout 20s) -> prossimo slot/modello/provider -> cache 24h -> cap giornaliero e rate limit per IP. Chiavi solo da env (`*_API_KEYS`, virgola). Diagnostica: GET `/api/ai` con header `x-admin-token` = `ADMIN_TOKEN`; UI a `/#admin`. Nessuna chiave nei log/risposte (testato).
## Persistenza (da fare, Fase K)
Introdurre `src/storage/` con interfaccia Repository, adattatori Local e Supabase, migrazione ed export.

## Persistenza e cloud (Fase K)
Locale sempre attivo (localStorage). Se VITE_SUPABASE_URL/VITE_SUPABASE_PUBLISHABLE_KEY esistono: login facoltativo (email+password), tabella `user_state` (1 riga jsonb per utente, RLS own-row). Sync: pull al login, vince updatedAt piu' recente, backup locale prima di sostituire, push differito 3s. Libreria caricata in lazy solo se configurato. Export/import JSON in Profilo.
