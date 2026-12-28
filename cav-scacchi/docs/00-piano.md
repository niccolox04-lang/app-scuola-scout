# CAV-Scacchi · piano e decisioni

App di scacchi del Liceo Cavour: si impara con un percorso a tappe e si gioca contro compagni, motore e allenatore IA.

## Idea guida
Nel percorso **tu sei un pedone**: parti dalla seconda traversa e sali fino all'ottava, dove promuovi. Ogni traversa è un mondo di lezioni. Ti accompagna **Camillo**, un pedone con gli occhialini di Cavour.

## Sezioni
| Sezione | Contenuto |
|---|---|
| Anteprima | Un matto in due mosse da risolvere subito, poi accesso o registrazione |
| Accesso | Solo `@lcavour.it`, email di conferma, recupero password |
| Cammino | 7 mondi, lezioni con 3 livelli ciascuna, esami per saltare avanti |
| Palestra | Tattiche per tema, Assalto a tempo, coordinate, aperture, finali, ripasso dei tuoi errori, esercizio del giorno |
| Gioca | Avversario online, sfide a un compagno, partite a giorni, varianti, tornei, personaggi, Maestro IA, due giocatori sullo stesso telefono |
| Analisi | Precisione, grafico, momenti chiave; gli errori diventano esercizi |
| Classifiche | Settimana, classi, punteggio di gioco |

## Decisioni
| N. | Decisione | Perché |
|---|---|---|
| D1 | React + TypeScript + Vite, Supabase | Come le altre app CAV |
| D2 | Tabelle nello schema privato `chess`; l'app usa solo funzioni in `public` | Nessuna tabella raggiungibile dal browser |
| D3 | Il dominio `@lcavour.it` è imposto da un trigger su `auth.users` | Vale anche se nel dashboard si dimentica un'impostazione |
| D4 | Le mosse online passano da una Edge Function che verifica le regole | Il browser non può inventare mosse o risultati |
| D5 | Orologi e scadenze calcolati dal server | Non si bara cambiando l'ora |
| D6 | Realtime manda solo un segnale; lo stato si rilegge dal database. C'è anche un controllo periodico | Una notifica persa non blocca la partita |
| D7 | Tra studenti solo messaggi pronti, niente chat libera | Utenti minorenni, nessuna moderazione necessaria |
| D8 | Allenatore IA con 20 fornitori possibili in fila; se nessuno risponde interviene Stockfish | L'allenamento funziona sempre |
| D9 | All'IA vanno solo posizione, mosse e domanda. Mai nome, classe o email. Il testo scritto dagli studenti va solo ai fornitori più noti; rivenditori e servizi gratuiti ricevono solo posizioni e mosse | Minimizzazione dei dati |
| D10 | Nessun blocco a pagamento o a tempo: i 3 cuori valgono solo dentro la lezione | È una scuola, non un negozio |
| D11 | Server locale con Postgres vero (`npm run locale`) | Si prova tutto senza Supabase |
| D12 | Sito su cav-scacchi.netlify.app e database su Supabase, autorizzati il 23 dicembre 2026 | Richiesta del proprietario |
| D13 | Gli avvisi delle partite a giorni partono vuoti: il testo lo scrive l'app sul telefono | A Google, Apple e Mozilla non arriva nulla della partita |
| D14 | Amministrazione su `/admin`: ruolo solo alle email dell'elenco sul server, controllato a ogni chiamata e ogni intervento resta nel registro | Si tocca il profilo di minorenni |

## Limiti noti
- I punti esperienza (XP) delle lezioni sono calcolati nel browser: il server mette tetti per lezione e per giorno, ma non rifà gli esercizi. Il punteggio delle partite online è invece tutto lato server.
- Non c'è un controllo automatico su chi usa un motore durante le partite online: c'è la segnalazione.
