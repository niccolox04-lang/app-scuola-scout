# CHANGELOG
## Master Upgrade — Fase J (AI Router)
Creati: netlify/lib/router.ts, scripts/test-router.mts, src/AdminPanel.tsx, PROJECT_STATUS.md, ARCHITECTURE.md, CHANGELOG.md, TODO.md
Modificati: netlify/functions/ai.ts (ora sottile), src/main.tsx (admin lazy), src/ai.ts (nuovi errori), src/App.tsx (rimosso codice morto Soon), package.json (script test, rimosso @netlify/functions inutilizzato), .env.example
Aggiunte: provider NVIDIA NIM, provider extra via AI_EXTRA_PROVIDERS, AI_DISABLED_PROVIDERS, cache, cap giornaliero, cooldown per tipo di errore, diagnostica.
## Fasi 1-8 precedenti
Vedi REPORT.md.

## Master Upgrade — Fase J (estesa) + Fase K (Supabase)
Creati: netlify/lib/providers.ts (15 provider dal vecchio HTML, senza chiavi), scripts/extract-keys.mjs (migrazione locale chiavi), src/storage/{client,useSync}.ts, src/Account.tsx, supabase/migrations/001_user_state.sql
Modificati: netlify/lib/router.ts (15 provider, keyless opt-in, Cloudflare account id, strip <think>, 402/400), scripts/test-router.mts (17 test), src/store.ts (updatedAt, replace), src/App.tsx, package.json (+@supabase/supabase-js), .env.example

## Fase M — Monitoraggio traffico
Creati: supabase/migrations/002_ai_usage.sql, netlify/lib/usage.ts, SETUP.md
Modificati: netlify/lib/router.ts (eventi per richiesta), netlify/functions/ai.ts (registra + GET stats), src/AdminPanel.tsx (dashboard), scripts/test-router.mts (20 test), .env.example

## Aggiornamento 3 — Gramma e Lectio, tutto collegato
Nuovi: src/Bot.tsx (chatbot Gramma e Lectio + schede Home), src/ground.ts (dati verificati come fonte per i bot)
Riscritti: src/Discover.tsx (Lectio, Brani, Metrica, Retorica, Missioni; etimologia e biografie ora via Lectio)
Collegamenti: documento attivo condiviso (store.ctx), passaggi tra sezioni (store.botDraft/openBot), Traduzione -> Gramma/Lectio, Errori -> Gramma, Brani -> Traduzione/Gramma/Lectio, palette comandi
Base grafica: aggiornamento del tuo cav-aggiornamento-2.zip (unito al progetto)
Rimossi: src/Tutor.tsx, src/Tutorial.tsx (sostituiti da Bot.tsx e ui/Tutorial.tsx)

## Aggiornamento 4 — file di ogni tipo, strumenti nelle chat, database corretto
Database (applicato via connettore Supabase): migrazione 003 — permessi API corretti. Prima le scritture su ai_usage davano 403 (registro traffico vuoto) e la sincronizzazione utenti avrebbe fallito; rimossi TRUNCATE/REFERENCES/TRIGGER ad anon e authenticated.
Nuovi: src/ingest.ts (testo, HTML, docx/odt, PDF anche scansionato, immagini con AI a visione e ripiego OCR), src/Widgets.tsx (quiz/verifica/missione, flashcard, albero, scansione metrica, figure retoriche con verifica delle citazioni)
Router: immagini (parti multimodali) solo verso provider con visione (AI_VISION_PROVIDERS, default gemini), errore no_vision per il ripiego OCR; 21 test
Rimossi (sostituiti dalle chat): Exam, SyntaxTree, MeterLab, Rhetoric, quests.json, Trainer, Etimologia statica
Grafica: aurora animata, grana, riflesso che segue il puntatore, scrollbar, widget delle chat

## Aggiornamento 5 — anteprima con accesso, percorso a nodi, lessico, due lingue
Nuovi: src/Landing.tsx (anteprima + accesso obbligatorio), src/LexiconPanel.tsx (etimologie nel flusso di traduzione), src/LangCards.tsx, src/ui/HomeCustomize.tsx, src/content/syllabus.ts (40 lezioni per lingua), src/content/gen.ts (lezioni generate dall'AI e salvate), 11 lezioni scritte (lat-s05..s11, grc-s04..s08), 17 autori e 25 brani aggiunti
Modificati: Path.tsx (mappa a nodi), App.tsx (accesso obbligatorio, Home personalizzabile, selettore lingua), HomeExtras.tsx, TranslationStudio.tsx, store.ts (ety, gen), ai.ts (maxTokens), ui/prefs.ts + ui/fx.ts (popup, aurora, compatto), storage/useSync.ts (stato loading)

## Aggiornamento 6 — account verificato dal server, memoria, ripetizioni, timer, parte legale
Database (applicato via connettore Supabase, testato con utenti di prova): consents, ratings, tutor_profiles, conversations, messages, reports + funzioni export_my_data / delete_my_account, filtro contatti server-side, limiti messaggi, permessi minimi.
Nuovi: netlify/lib/auth.ts, src/Legal.tsx + legal/*, ui/ConsentGate, ui/CookieNotice, AccountTools, RatingPrompt, MemoryLab, Tutors, ui/focus + ui/FocusSheet, LEGAL_NOTES.md
Modificati: App.tsx (nuova navigazione: Studio = Traduzione/Memoria/Gramma, Ripetizioni, timer), Landing (età + link legali), netlify/functions/ai.ts (401 senza account), main.tsx (pagine legali, font locali), usage.ts + AdminPanel (valutazioni)

## Aggiornamento 7 — pacchetto completo unico
- Login sociale (Google/GitHub) RIMOSSO: accesso solo con email e password.
- Anteprima con accesso obbligatorio, percorso a nodi, lessico, due lingue in Home, personalizzazione Home, Memoria, Ripetizioni, timer, valutazione, parte legale (vedi LEGAL_NOTES.md).
- Tutti i file del progetto sono in questo unico zip: estrarlo sovrascrive il vecchio progetto.

## Aggiornamento 8 — chat anonime, ripetizioni nuove, account vuoti, test AI
- Chat anonime: nessun accesso diretto alle tabelle chat; tutto passa da funzioni che espongono solo alias (mai ID o email). Test con 3 utenti: ok.
- Elenco tutor solo tramite list_tutors(): nessun user_id esposto. Nuovi tutor evidenziati e invito a scrivere.
- Account nuovi: il dispositivo parte vuoto; al logout il dispositivo viene svuotato.
- Pannello admin: tutor visibili solo con token o account ADMIN_EMAIL.
- Test reale delle AI: npm run test:ai (con le tue chiavi, in locale).

## Aggiornamento 9 — chiavi personali, admin corretto
- Chiavi API personali (Profilo → «Le tue chiavi AI»): cifrate AES-256-GCM sul server (KEYS_ENCRYPTION_SECRET), mai mostrate di nuovo, usate per prime, con fallback alle chiavi del sito. Tabella user_api_keys senza accesso diretto.
- Pannello admin: se un'azione fallisce l'elenco si aggiorna da solo e spiega il motivo.

## Aggiornamento 10 — correzioni
- Approvazione/rifiuto tutor: il server non aveva il permesso di eseguire il controllo contatti (corretto nel database).
- Chat AI: modelli non validi rimossi (Gemini 3.x, Agnes 1.5/2.0, Cohere, Kilo), risposte più lunghe (1600–1800 token) per evitare risposte troncate, barra di avanzamento durante ogni richiesta.
- Valutazione app: compare dopo 5 minuti di utilizzo.
- Pulsanti: stile ben visibile.
- Gruppi di studio: limite tentativi di ingresso reso effettivo.

## Aggiornamento 11 — ripasso, copia, stampa, esercitazioni, quaderno, promemoria, gruppi
- Ripasso del giorno in Home: 5 parole in scadenza + l'ultimo errore da ricordare.
- Copia rapida: analisi, traduzione e tabelle negli appunti con un clic.
- Modalità stampa: tabelle e lezioni su foglio bianco (nasconde menu e controlli).
- Esercitazioni: 77 (latino) e 49 (greco) ricavate dalle tabelle verificate, con progressi e XP.
- Quaderno degli errori rifatto: filtri per categoria, ricerca, andamento settimanale, «Spiegamelo», «Quiz mirato», «Ricordato».
- Promemoria via email: consenso alla registrazione, frequenza scelta, link di disattivazione in ogni email. Invio con Resend (RESEND_API_KEY, REMINDER_FROM).
- Gruppi di studio: creazione, ingresso con codice, chat con alias, vocabolario comune, membri, segnalazioni, regole accettate.
- Non ancora fatto: 10–20 lezioni nuove (richiedono revisione dei contenuti).

## Aggiornamento 12 — Home ordinabile, profilo con panoramica
- Home: i blocchi (lingue, ripasso, continua, Gramma/Lectio, grafico, frase e parola del giorno) si riordinano con ▲ ▼ e si accendono o spengono uno per uno. Il ripristino riporta anche l'ordine originale.
- Profilo: panoramica con XP, rango, serie, lezioni, esercitazioni e vocabolario; attività degli ultimi 14 giorni; progresso di rango; medaglie sbloccate.
- Animazioni: comparsa a cascata dei blocchi e delle medaglie, barre che si riempiono (rispettano «riduci animazioni»).
- Non ancora fatto: lezioni nuove da 10 a 20 (richiedono revisione), e il resto del profilo (sezioni storiche) da riorganizzare.
- Lezioni aggiunte (da tabelle e regole di base verificate): lat-s04 Funzioni dei casi, lat-s10 Imperfetto e futuro, grc-s02 Spiriti e accenti.

## Aggiornamento 13 — gruppi di studio e promemoria con spazi dedicati
- Gruppi di studio: nuova scheda «Gruppi» nella sezione Studio. A sinistra l'elenco (crea, entra con codice), a destra l'area di lavoro con chat, vocabolario comune, membri e impostazioni. Mobile: l'area occupa tutto lo schermo.
- Promemoria: scheda con stato, tre scelte di frequenza (ogni 2 giorni, una volta a settimana, nessuno) e anteprima dell'email.
- Invio email isolato in un'unica funzione (sendMail): Resend oggi, Brevo predisposto con MAIL_PROVIDER=brevo e BREVO_API_KEY.

## Aggiornamento 14 — classe obbligatoria, traffico in tempo reale
- Dopo il primo accesso compare «Di che classe sei?» (A–H). Non si può chiudere né saltare. La scelta è salvata in Supabase (tabella student_classes, un solo valore per utente, modificabile solo dal gestore).
- Pannello admin, scheda Traffico AI: aggiornamento automatico ogni 10 secondi (attivabile).
- Limite noto: la maggior parte dei provider non espone via API il credito residuo. Il pannello mostra le richieste inviate e gli errori di quota, non il saldo.

## Aggiornamento 15 — quota gratuita stimata
- Pannello admin: per ogni provider, richieste nelle 24 ore rispetto al limite giornaliero stimato (per chiave). I limiti sono in src/quotas.ts e vanno verificati sui siti dei provider.

## Aggiornamento 16 — quota collegata a Supabase
- Vista v_quota_oggi su Supabase: chiamate AI di oggi per provider (dalla mezzanotte UTC), letta dalla tabella ai_usage.
- Pannello admin: la quota stimata usa questi dati reali di oggi (non più la finestra di 24 ore) e mostra il residuo per chiave.

## Aggiornamento 17 — verifica e correzione
- Correzione: netlify/functions/reminders.ts non compilava (un a-capo era finito dentro una stringa). Ora è corretto.
- Verificato: sintassi di tutti i file TypeScript; esistenza delle 26 funzioni del database usate dal codice, con nomi e parametri corrispondenti; esistenza delle tabelle usate; test automatici di router, admin, chiavi e metrica.
- Non verificato: build completo (manca node_modules qui), interfaccia nel browser, invio email.

## Aggiornamento 18 — revisione sicurezza e legale
- Logout: ora cancella anche la copia di sicurezza sul dispositivo (prima restava visibile al prossimo utente di un computer condiviso).
- Informativa: dichiarate la classe (A–H) e le chat dei gruppi, con durata di conservazione.
- Verificato: nessun segreto nel codice; solo variabili pubbliche nel browser; nessun uso di innerHTML o eval; token admin confrontato in tempo costante; RLS attiva su tutte le tabelle.
- Da fare dal gestore: attivare la protezione da password compromesse in Supabase; confermare il testo legale con un professionista o con la scuola.

## Aggiornamento 19 — tema «CAV» (stile del riferimento)
- Palette: inchiostro #130b31, crema #f8f5ff, viola #7650e9, rosa #f33f87, giallo #ffd04d, menta #22d8ae.
- Font: Bowlby One per titoli, Nunito per il testo, Gentium Plus per i testi classici (ha i caratteri greci). Font installati in locale, nessuna richiesta a Google.
- Card crema con bordo spesso e ombra piena; pulsanti gialli con bordo nero e ombra secca; campi bianchi con bordo spesso; navigazione scura a pillole.
- Barre di avanzamento menta→giallo; sfondo viola fisso come nel riferimento.
- Da verificare nel browser: alcuni componenti hanno gradienti propri e possono richiedere ritocchi.

## Aggiornamento 20 — anteprima 3D interattiva
- Pagina di accesso: l'anteprima dell'app è un oggetto 3D che segue il mouse (su telefono resta ferma). I nodi della lezione si possono toccare e avanzare, il messaggio si apre e si chiude, la parola si gira per mostrare l'etimologia.
- Rispetta «riduci animazioni».
- Non verificato nel browser.
