# CAV-Classics

## Avvio locale
1. `npm install`
2. `npm i -g netlify-cli` poi `netlify dev` (serve per la function `/api/ai`)
3. `npm run test:meter` (test del motore metrico), `npm run build` (tsc + vite)

## Deploy su Netlify
- Collega il repository; build `npm run build`, publish `dist` (gia' in `netlify.toml`).
- Environment variables (vedi `.env.example`): una o piu' chiavi per provider, separate da virgola, es. `GROQ_API_KEYS=k1,k2`.
  Provider: GROQ, GEMINI, CEREBRAS, OPENROUTER, MISTRAL. Nessuna chiave va nel frontend.
- Supabase (dopo): esegui `supabase/schema.sql` e imposta `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.

## Aggiungere contenuti
- Lezioni: JSON in `src/content/data/` · Tabelle: `src/grammar/data/` · Etimologie/autori/missioni: `src/discover/`.
