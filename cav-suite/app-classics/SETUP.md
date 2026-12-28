# SETUP — pubblicazione da zero (Windows)

Prerequisiti: Node.js LTS, account Netlify, progetto Supabase gia' configurato (le 2 query SQL eseguite).

1. Decomprimi lo zip in `C:\Users\Windows\Documents\cav-classics` (usa il percorso "Documents", non "Documenti").
2. Copia il tuo file `.env` dentro quella cartella (accanto a package.json).
3. Apri il Prompt dei comandi nella cartella ed esegui, uno alla volta:
   - `npm install`
   - `npm run build`            (deve finire con "built in")
   - `netlify login`            (solo se non sei gia' loggato)
   - `netlify sites:create`     (scegli il team; nome a piacere o vuoto)
   - `netlify env:import .env`
   - `netlify deploy --prod --build`
4. Supabase > Authentication > URL Configuration: Site URL = indirizzo che Netlify stampa.
   Providers > Email: disattiva "Confirm email" per le prove.
5. Prova: Profilo (crea account) · Home (Tutor AI) · `tuo-sito/#admin` (password = ADMIN_TOKEN del .env).

NON usare `netlify init` ne' `npm audit fix --force`.

## Aggiornamenti futuri (metodo facile)
Scarica lo zip "overlay", decomprimilo SOPRA la cartella del progetto (conferma la sovrascrittura), poi fai doppio clic su `deploy.bat`.

## Accesso con Google / GitHub (Supabase > Authentication > Providers)
Per tutti: Authentication > URL Configuration: Site URL = https://cav-classics.netlify.app e aggiungi lo stesso indirizzo in Redirect URLs.
- GitHub (2 minuti): github.com/settings/developers > New OAuth App. Homepage = indirizzo del sito. Callback URL = https://wnegmhidrxifeehmnjyt.supabase.co/auth/v1/callback. Copia Client ID e Client secret in Supabase > Providers > GitHub > Enable.
- Google (10 minuti): console.cloud.google.com > nuovo progetto > APIs & Services > OAuth consent screen > Credentials > Create OAuth client ID (Web). Redirect URI = lo stesso callback di sopra. Incolla Client ID e secret in Supabase > Providers > Google > Enable.
- Apple: richiede un account Apple Developer a pagamento (99 $/anno). Per attivare il pulsante: variabile VITE_AUTH_PROVIDERS=google,github,apple e nuovo deploy.

## Accesso con Google e GitHub (passi che solo tu puoi fare: servono i tuoi account)
Callback da usare ovunque: https://wnegmhidrxifeehmnjyt.supabase.co/auth/v1/callback
1. GitHub (2 min): github.com/settings/developers > New OAuth App. Homepage = https://cav-classics.netlify.app, Callback = l'indirizzo qui sopra. Genera il Client secret.
   Supabase > Authentication > Sign In / Providers > GitHub > Enable > incolla Client ID e Secret > Save.
2. Google (10 min): console.cloud.google.com > nuovo progetto > Google Auth Platform / OAuth consent screen (External) > Clients > Create OAuth client (Web application). Authorized redirect URI = l'indirizzo qui sopra. Copia Client ID e Secret.
   Supabase > Providers > Google > Enable > incolla > Save.
3. Supabase > Authentication > URL Configuration: Site URL = https://cav-classics.netlify.app ; Redirect URLs: aggiungi lo stesso indirizzo.
4. Provale dall'anteprima del sito (pulsanti "Continua con Google/GitHub").
Nota: finche' un provider non e' attivato il pulsante mostra un avviso; l'accesso con email funziona subito (in Supabase disattiva "Confirm email" se vuoi provarlo senza conferma).

## Chiavi Groq aggiuntive (fallback)
Nel file .env la riga GROQ_API_KEYS accetta più chiavi separate da virgola, senza spazi:
GROQ_API_KEYS=<chiave_attuale>,<nuova_chiave_1>,<nuova_chiave_2>
Poi: `netlify env:import .env` e `deploy.bat`. Le chiavi si usano a rotazione e vanno in pausa da sole se esauriscono la quota.
(Attenzione: chiavi create dallo stesso account Groq condividono gli stessi limiti giornalieri; ne servono di account diversi per aumentare la quota.)

## Verifica dell'account lato server
Attiva di default quando Supabase è configurato: senza accesso l'endpoint AI risponde 401 e i limiti sono per utente. Per spegnerla: AI_REQUIRE_AUTH=0.

## Ripetizioni: moderazione (dalla dashboard Supabase > Table Editor)
- tutor_profiles: i nuovi profili sono `pending`. Dopo averli controllati metti status = `approved` (o `suspended` per sospendere).
- reports: segnalazioni degli utenti (status `open`); dopo averle gestite mettile `handled`.
- messages / conversations: puoi leggere le chat segnalate; per rimuovere un utente cancellalo da Authentication > Users (i suoi dati spariscono a cascata).

## Valutazioni
Tabella `ratings` (1-5 stelle + commento). La media compare anche in /#admin.

## Aggiornare
Decomprimi lo zip sopra la cartella, poi doppio clic su deploy.bat (installa i nuovi pacchetti: font locali).

## Test delle AI con le tue chiavi
Nella cartella del progetto: `npm run test:ai`. Mostra per ogni provider e modello se risponde (OK) o il motivo dell'errore (chiave, quota, modello inesistente). Non mostra mai le chiavi.

## Sicurezza account
Supabase > Authentication > Sign In / Providers > Password: attiva "Leaked password protection".

## Chiavi personali (nuovo)
1. Genera la chiave di cifratura (PowerShell): `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
2. Mettila nel `.env` come `KEYS_ENCRYPTION_SECRET=...` (lascia lo stesso valore: cambiarlo rende illeggibili le chiavi già salvate).
3. `netlify env:import .env` poi `deploy.bat`.
Senza questa variabile la sezione chiavi resta disattivata e i tutor usano solo le chiavi del sito.

## Promemoria via email (Resend)
1. Crea un account su resend.com (gratis) e genera una API key.
2. Nel .env aggiungi: RESEND_API_KEY=<la chiave>  e  REMINDER_FROM="CAV Classics <promemoria@tuo-dominio>"
   Senza un dominio verificato Resend invia solo al tuo indirizzo: per gli studenti serve un dominio verificato.
3. netlify env:import .env  e  deploy.bat. Il invio parte ogni giorno alle 08:00 UTC.
