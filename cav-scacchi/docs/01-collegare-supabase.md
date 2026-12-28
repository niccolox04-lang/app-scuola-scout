# Mettere online CAV-Scacchi

## Stato al 23 dicembre 2026
| Parte | Stato |
|---|---|
| Database (migrazioni 0001–0008) | Online, uguale a quello provato in locale |
| Migrazione 0009 (amministratori fissi) | Online dal 24-12-2026 |
| Funzioni `play-move`, `coach`, `avvisi` | Online |
| Sito | Su https://cav-scacchi.netlify.app, chiuso dal login di Netlify per scelta del proprietario |
| Chiavi IA (punto 4) | Nel Vault di Supabase per Groq, Z.ai, Cloudflare e Agnes; da provare dal centro di amministrazione e poi da rigenerare |
| Email con Brevo e indirizzi del sito (punto 5) | **Da impostare**: senza, gli studenti non riescono a registrarsi |
| Amministratori (punto 8) | Elenco di due email caricato il 24-12-2026; il primo account è attivo, il secondo diventa amministratore quando si registra |

Online la 0005 risulta applicata due volte (`0005_permissions_di_nuovo`): è voluto, i permessi vanno ridati dopo la 0003. I punti 1, 2, 3 e 6 servono solo per rifare tutto da zero.

Serve circa un'ora la prima volta. Le chiavi e le password le inserisci sempre tu, nei siti dei servizi: non vanno mai scritte nel codice.

## 1. Progetto Supabase
1. Crea un progetto nuovo in una regione europea (per esempio Francoforte). Non usare quello di un'altra app CAV.
2. Copia `.env.example` in `.env.local` e metti indirizzo e chiave **publishable** (Project Settings > API Keys).

## 2. Database
Dalla cartella del progetto:

```powershell
npx supabase login
```
```powershell
npx supabase link --project-ref CODICE-DEL-PROGETTO
```
```powershell
npx supabase db push
```

In alternativa apri SQL Editor e incolla i nove file di `supabase/migrations`, in ordine.
I file `0006` e `0007` usano `pg_cron` e `pg_net`: se il progetto non li permette, attivali in Database > Extensions e riesegui. Poi, per far partire gli avvisi, in SQL Editor:

```sql
insert into chess.config values ('functions_url', 'https://CODICE-DEL-PROGETTO.supabase.co/functions/v1');
```

## 3. Funzioni
```powershell
npx supabase functions deploy play-move --no-verify-jwt
```
```powershell
npx supabase functions deploy coach --no-verify-jwt
```
```powershell
npx supabase functions deploy avvisi --no-verify-jwt
```

`--no-verify-jwt` non le lascia aperte: ogni funzione controlla da sé chi sta chiamando.

## 4. Allenatore IA (facoltativo)
1. Fai doppio clic su `Prova chiavi IA.bat`, nella cartella del progetto.
2. Copia il tuo elenco di chiavi, in qualunque ordine: il programma lo aspetta, lo riconosce e prova ogni chiave davvero.
3. Si apre la pagina di Supabase: clicca nel campo del nome, incolla e salva.

Le chiavi non finiscono su disco né sullo schermo. L'esito, senza chiavi, resta in `esito-chiavi.log`.
In alternativa aggiungile a mano in Edge Functions > Secrets, con i nomi di `supabase/functions/.env.example`. Poi in Amministrazione > IA il pulsante «Prova tutte le chiavi» dice quali rispondono, e puoi spegnere i fornitori che non vuoi.
L'app prova i fornitori in fila; se nessuno risponde resta il motore Stockfish.
Aggiungi anche `APP_ORIGIN` con `https://cav-scacchi.netlify.app`.

**Attenzione:** gli utenti sono minorenni. Prima di attivare un fornitore leggi i suoi termini e chiedi alla scuola. I termini di Google per le API Gemini hanno vietato le app rivolte ai minori di 18 anni: verifica la versione in vigore prima di usarle.

## 5. Accesso ed email con Brevo
Nel dashboard di Supabase:

| Dove | Che cosa impostare |
|---|---|
| Authentication > URL Configuration | Site URL: `https://cav-scacchi.netlify.app`. Redirect URLs: `https://cav-scacchi.netlify.app/**` |
| Authentication > Sign In / Providers > Email | **Confirm email** attivo, password minima 8 |
| Authentication > Emails > SMTP Settings | Custom SMTP attivo: host `smtp-relay.brevo.com`, porta `587`, utente e chiave SMTP presi da Brevo (SMTP & API). Mittente: un indirizzo verificato in Brevo |
| Authentication > Emails > Templates | *Confirm signup*: incolla `supabase/templates/conferma.html`. *Reset password*: incolla `supabase/templates/recupero.html` |
| Authentication > Rate Limits | Alza le email all'ora, per esempio 100, se si iscrive una classe intera |

In Brevo verifica il mittente e, se puoi, il dominio (record SPF e DKIM): senza, i messaggi finiscono nello spam. Controlla anche il limite giornaliero del tuo piano.
Il dominio `@lcavour.it` è controllato dal database, quindi vale anche se qualcuno prova a saltare l'app.

## 6. Sito
1. Netlify: importa la cartella o il repository. `netlify.toml` contiene già tutto.
2. In Site configuration > Environment variables metti `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Torna al punto 5 e metti l'indirizzo definitivo in Site URL e in `APP_ORIGIN`.

## 7. Controllo
```powershell
npm run verifica:supabase
```

Poi fai la prova vera: registrati con la tua email, apri il messaggio, conferma, gioca una partita con un secondo account da un altro dispositivo.

## 8. Chi gestisce l'app
È amministratore solo chi si registra con un'email dell'elenco. Dall'app nessuno può dare o togliere il ruolo. L'elenco si cambia in SQL Editor (email separate da virgole):

```sql
insert into chess.config values ('admin_email', 'prima@lcavour.it,seconda@lcavour.it')
on conflict (name) do update set value = excluded.value;
```

Vale subito, anche per chi è già registrato. L'amministrazione è su `/admin` e nel profilo: panoramica e segnalazioni, utenti, partite e tornei, IA, registro.

## Se qualcosa non va
| Problema | Causa probabile |
|---|---|
| Un programma Node non si collega (UNABLE_TO_VERIFY_LEAF_SIGNATURE) | Avast firma le connessioni con un certificato di Windows: avvia Node con `--use-system-ca`. «Prova chiavi IA» lo fa già da solo |
| «Puoi registrarti solo con la tua email @lcavour.it» con un'email giusta | Le migrazioni non sono complete |
| Il messaggio non arriva | SMTP non attivo o mittente non verificato: guarda Authentication > Logs e il registro di Brevo |
| Il link porta a una pagina sbagliata | Site URL |
| Le mosse online non partono | `play-move` non pubblicata |
| La partita si aggiorna in ritardo | Realtime non attivo: l'app controlla comunque ogni pochi secondi |
