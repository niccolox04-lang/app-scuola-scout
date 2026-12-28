# Privacy: che cosa decidere con la scuola

Gli utenti sono in gran parte minorenni. L'app è pronta dal lato tecnico, ma prima dell'apertura servono queste decisioni. Il testo in `src/pagine/Privacy.tsx` è una **bozza**.

## Da completare
- [ ] Titolare del trattamento e contatto del DPO
- [ ] Base giuridica e, se serve, consenso dei genitori per chi ha meno di 14 anni
- [ ] Accordi con i fornitori: Supabase, Brevo, Netlify, servizi IA scelti
- [ ] Elenco dei fornitori IA attivi (oppure nessuno: l'app funziona lo stesso)
- [ ] Quanto conservare gli account di chi lascia la scuola
- [ ] Chi ha il ruolo di gestione

## Che cosa fa già l'app
| Tema | Come |
|---|---|
| Dati raccolti | Email, nickname, anno e sezione, attività di gioco. Nessun nome e cognome |
| Accesso ai dati | Tabelle non raggiungibili dal browser, solo funzioni che controllano chi chiama |
| Visibile agli altri | Nickname, avatar, classe, punteggi delle partite, traguardi. Mai l'email |
| Messaggi | Solo sei frasi pronte, nessuna chat |
| IA | Riceve posizione e mosse. Il testo della domanda va solo ai fornitori più noti, mai a rivenditori e servizi gratuiti. Limite giornaliero per persona |
| Avvisi sul telefono | Facoltativi. Partono vuoti; si salva solo l'indirizzo del browser, cancellato quando si spengono |
| Amministrazione | Solo chi ha il ruolo. L'email si vede aprendo la scheda, e ogni apertura resta nel registro |
| Diritti | Scarica i miei dati, elimina account, esci dalle classifiche |
| Segnalazioni | Le vede solo chi gestisce l'app |
| Tracciamento | Nessuna statistica o risorsa di terzi nelle pagine |
