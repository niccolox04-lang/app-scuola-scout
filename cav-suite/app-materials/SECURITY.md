# Sicurezza di Cav Materials

## Misure nel codice e nel database
- **Accesso**: regole RLS su ogni tabella; file in bucket privato; link firmati a scadenza breve.
- **Dominio @lcavour.it** imposto dal database alla registrazione.
- **Staff con verifica in due passaggi**: docenti e admin agiscono nel database solo con aal2 (TOTP).
- **Ruoli protetti**: studenti e docenti non possono cambiare sezione o ruolo; ogni cambio finisce nel registro.
- **Permessi minimi**: funzioni di sicurezza non eseguibili da anonimi; chiavi di servizio solo nelle Edge Functions.
- **File**: il tipo MIME è deciso dall'estensione in una lista chiusa; la firma del file deve corrispondere (un PDF deve iniziare con %PDF). Le anteprime passano da un Blob con il tipo deciso dal server, quindi un file malevolo non viene eseguito come pagina web. I download sono sempre allegati.
- **Limiti**: 100 caricamenti al giorno e 2 GB per utente; 50 allegati per materiale; 2000 flashcard per utente.
- **AI**: input validato (numero di messaggi, lunghezza, formato), dimensione massima della richiesta, quota di 60 richieste all'ora per utente nel database. Se il database non risponde, l'AI si blocca (fail closed).
- **Testi generati dall'AI**: validati prima di essere salvati e di nuovo prima di essere mostrati; mai eseguiti.
- **Chiavi AI personali**: cifrate con AES-256-GCM; la chiave di cifratura sta solo nei Secret delle Edge Functions.
- **Password**: 12 caratteri minimo. L'eliminazione dell'account richiede di nuovo la password.
- **Registrazione**: non rivela se una mail è già registrata.
- **Intestazioni HTTP**: CSP restrittiva, `frame-ancestors 'none'`, `nosniff`, HSTS con preload, COOP e CORP.
- **Nomi pubblici**: solo nome e iniziale del cognome.
- **CORS**: le funzioni accettano richieste solo dal dominio di `ALLOWED_ORIGIN`.
- **Dipendenze**: versioni esatte (`.npmrc`), `npm audit` con soglia "high".

## Checklist obbligatoria prima di pubblicare
Supabase → Authentication
- [ ] Confirm email attiva
- [ ] Minimum password length: 12
- [ ] Leaked password protection attiva (piano a pagamento)
- [ ] MFA TOTP abilitata nel progetto
- [ ] Site URL e Redirect URL: solo il dominio Netlify, nessun wildcard
- [ ] Rate limit per email e per IP; CAPTCHA (Turnstile) sulla registrazione, se disponibile
- [ ] JWT expiry ≤ 3600 secondi
- [ ] Anonymous sign-ins disattivati

Supabase → Storage
- [ ] Bucket `materials` privato, limite 50 MB

Supabase → Edge Functions (Secrets)
- [ ] `ALLOWED_ORIGIN` = dominio di produzione esatto (es. `https://cav-materials.netlify.app`)
- [ ] `KEYS_ENCRYPTION_SECRET` di almeno 32 caratteri casuali, usato solo qui
- [ ] Chiavi dei provider impostate solo per quelli effettivamente usati

Database
- [ ] Backup automatici attivi
- [ ] Solo gli admin strettamente necessari con `ruolo = 'admin'`, ciascuno con verifica in due passaggi attiva
- [ ] Verificare con `select tablename, rowsecurity from pg_tables where schemaname = 'public'` che ogni tabella abbia RLS attivo

Dipendenze e deploy
- [ ] `npm ci` e `npm audit` senza vulnerabilità alte o critiche
- [ ] Build senza errori di TypeScript
- [ ] Header di sicurezza verificati con securityheaders.com dopo il deploy

## Rischi residui
- **Nessuna scansione antivirus**: i file dannosi possono essere scaricati da altri. Il contenuto non viene mai eseguito nel browser, ma per una protezione completa serve un servizio di scansione.
- **Verifica della sezione**: la sezione è dichiarata alla registrazione. Una verifica forte richiede un elenco fornito dalla segreteria.
- **Limite nel router AI**: il limite per istanza è approssimato; la quota nel database è esatta.
- **Log del fornitore**: possono contenere indirizzi IP; la retention va configurata come indicato nell'informativa.
- **CSP**: 'unsafe-inline' resta per gli stili generati da React; va verificato con i browser prima di rimuoverlo.
- **Revisione legale**: informativa e termini sono bozze tecniche e vanno verificati da un professionista.

## Segnalare una vulnerabilità
Scrivi a **cav-apps@tutamail.com** con una descrizione e i passi per riprodurla. Non testare su dati di altri utenti.
