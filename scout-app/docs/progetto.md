# Passo (nome provvisorio) – progetto

## Perché
Uno scout cambia branca, quaderni e strumenti ogni pochi anni e perde il filo. Passo è una sola app
che lo accompagna dal Branco alla Comunità Capi, e che cambia con lui.

## Idea guida: un manifesto
Blocchi di colore pieni, caratteri enormi, disegni piatti. Un colore forte per ogni branca, che al passaggio cambia.

| Mondo | Colore | Disegno | In primo piano |
|---|---|---|---|
| Branco | giallo | il lupo che ulula | Libro di caccia, specialità, sestiglie |
| Reparto | verde | il campo | Squadriglie, specialità, servizi a turno |
| Strada | rosso | la strada | Route e servizio, attività, catechesi |
| Co.Ca. | blu | il fuoco di notte | Riunioni, censimenti, cassa, autofinanziamenti |

Colori in `src/art.tsx`. Carattere unico: Archivo. Tema chiaro, scuro o automatico, più la visione notturna rossa.

## Account e gruppi
- `server/api.mjs`: account, gruppi, codici, calendario, presenze, avvisi. Un solo file di dati, `data/passo.db`, nessun servizio esterno.
- Ruoli: amministratore (tutto il gruppo), capo (la sua branca), ragazzo, genitore. Un gruppo può avere più amministratori, mai zero.
- Si entra con il codice della branca; poi un capo approva. Prima dell'approvazione non si vede niente.
- Ogni branca vede i suoi appuntamenti e quelli di tutto il gruppo. Le modifiche arrivano subito agli altri.
- Campo, magazzino e imprese si possono condividere (`src/boards.ts`, `src/screens/shared.tsx`). Campo e magazzino: li vedono
  e li cambiano i capi della branca e gli amministratori, uno per branca. Imprese: le vede tutta la branca; un ragazzo può
  prendersi un compito libero, lasciarlo e segnarlo fatto, il resto lo cambiano i capi.
- Un lavoro condiviso è fatto di caselle (`src/cells.ts` e `BOARDS` in `server/api.mjs`): se due persone cambiano cose diverse restano
  entrambe; sulla stessa casella vince l'ultima. Condividere sposta: sul dispositivo non resta un doppione.
- Password dimenticata: codice di recupero dato alla registrazione. Passo non manda email.
- `npm run prove` apre un indirizzo e un archivio separati (127.0.0.1:5190, `data/prove`); `node server/prove.mjs` li riempie con un gruppo inventato.
- `npm run dev` per lavorarci; `npm run build` e poi `npm start` per il server vero (porta 5180).

## Sezioni
Registro unico in `src/features.tsx`: aggiungere una sezione vuol dire aggiungere una riga lì.
- **Il mio cammino:** sentiero, diario, libro di caccia, specialità, route e servizio, imprese e progetti, scuola e scout, cosa so fare.
- **Al sicuro:** emergenza (sempre in alto, «SOS»), primo soccorso, meteo, come stai?, crescere al sicuro, situazioni difficili.
- **Il campo:** scadenze contate dalla partenza, menù e spesa, moduli, messaggi alle famiglie in sette lingue, magazzino.
- **Insieme:** il mio gruppo, calendario, sestiglie e squadriglie, servizi a turno, attività, giochi, squadre e cronometro, canzoniere, notizie, Europa. Nel calendario: passaggi in auto.
- **Fede:** messa, catechesi e preghiera.
- **Co.Ca.:** riunioni e presenze, censimenti, cassa e preventivo campo, autofinanziamenti.
- **Tecnica:** nodi, messaggi, segni di pista, bussola, luce, zaino, cambusa, cielo stasera, misurare a occhio.

## Regole
- Si può usare senza account. Sentiero, diario, cassa e registri restano sul dispositivo; sul server va solo ciò che serve al gruppo.
- Senza internet si vede l'ultima copia del calendario; per rispondere o pubblicare serve la rete.
  Fanno eccezione le modifiche dei capi a campo, magazzino e imprese già condivisi: aspettano sul dispositivo e partono quando torna la rete.
- Niente pubblicità, tracciamento, classifiche tra ragazzi o chat private adulto-minore.
- Dei ragazzi: nome breve e anno di nascita. Niente dati sanitari, codici fiscali o indirizzi.
- Nessun emblema di associazioni: solo disegni originali.
- Passi, specialità e tracce di catechesi sono spunti dell'app, non programmi ufficiali.
- Canti e testi: solo opere libere da diritti o scritte da noi. Gli altri li aggiunge chi usa l'app.

## Limiti da dire sempre
- **Meteo:** Open-Meteo (CC BY 4.0), gratuito solo per uso non commerciale. Parte solo se lo chiede la persona; riceve coordinate arrotondate. Le soglie sono scelte nostre: contano le allerte ufficiali.
- **Come stai? / Crescere al sicuro / Situazioni difficili:** testi nostri, da far rivedere a uno psicologo e al referente tutela prima di pubblicare. Numeri d'aiuto controllati a dicembre 2026.
- **Denuncia infortuni entro 30 giorni:** da guide AGESCI e Marsh fino al 2025; va verificata ogni anno.
- **Traduzioni (famiglie, frasi):** scritte da noi, da far rileggere a madrelingua.
- **Passaggi in auto:** li offrono solo adulti approvati; i nomi di chi viaggia li vedono chi guida e i capi.
- **Account:** l'email non viene verificata e gli account vivono solo dove gira il server.
- **Calendario di gruppo:** si aggiorna da solo dentro Passo; verso Google o Apple si esporta un file .ics, che non si aggiorna.
- **Censimenti:** Passo prepara e controlla; l'invio si fa sul portale Buona Strada con le credenziali del capo.
  La scadenza del 15 gennaio viene dagli anni scorsi e va verificata ogni anno.
- **Notizie:** titolo, data e collegamento, mai il testo. I siti non permettono la lettura diretta dal browser:
  passano dal nostro server. `public/_redirects` serve solo per una copia statica su Netlify, senza account.
- **Calendario liturgico:** calcolato per il rito romano in Italia; feste locali e patroni possono cambiarlo.

- **Lavori condivisi:** menù (con gli allergeni) e moduli restano sul dispositivo. Nei compiti basta il nome breve.

## Dopo
1. Mettere online il server (con HTTPS e copie di sicurezza). Prima: consensi dei genitori, informativa e
   valutazione d'impatto privacy, perché ci sono minori.
2. Prova con un gruppo vero; revisione dei contenuti con capi, un assistente e un soccorritore.
3. Francese, tedesco, spagnolo, polacco; altre associazioni e altre fonti di notizie.
4. Gemellaggi tra unità europee, sempre mediati dai capi.
5. Pubblicazione online e negli store.
