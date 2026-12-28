# CAV-Scacchi

App di scacchi del Liceo Cavour: un percorso di lezioni, una palestra di tattiche, partite online e un allenatore.

## Provarla sul tuo computer
Fai doppio clic su `Avvia CAV-Scacchi.bat`, oppure:

```powershell
npm install
npm run locale
```

Si apre su http://localhost:5180 con un database vero ma locale. Le email di conferma arrivano su http://localhost:54321/posta. Non serve nessun account.
Per ricominciare da zero: chiudi l'app e cancella la cartella `locale/dati`.

## Comandi
| Comando | Che cosa fa |
|---|---|
| `npm run locale` | App completa sul computer |
| `npm run check` | Tipi, contenuti, database, build |
| `npm run build` | Sito pronto in `dist` |
| `npm run chiavi` | Prova le chiavi IA e le prepara per Supabase (o doppio clic su `Prova chiavi IA.bat`) |
| `npm run verifica:supabase` | Controlla la configurazione online (solo lettura) |

## Dove sta che cosa
| Cartella | Contenuto |
|---|---|
| `src/contenuti` | Lezioni, aperture, finali, temi, traguardi |
| `src/pagine` | Schermate |
| `src/gioco` | Personaggi, giudizio sulle mosse, allenatore |
| `supabase/migrations` | Database, da eseguire in ordine |
| `supabase/functions` | Arbitro delle mosse (`play-move`), allenatore IA (`coach`), avvisi sul telefono (`avvisi`) |
| `supabase/templates` | Email di conferma e di recupero |
| `locale` | Server per provare tutto in locale |

## Per andare online
Segui [docs/01-collegare-supabase.md](docs/01-collegare-supabase.md). Le decisioni prese sono in [docs/00-piano.md](docs/00-piano.md), cosa far approvare alla scuola in [docs/02-privacy.md](docs/02-privacy.md).

## Licenze
Stockfish è GPLv3 ([testo](public/stockfish/LICENSE.txt)): resta un file separato e il suo codice sorgente è su https://github.com/nmrugg/stockfish.js. Tattiche: database Lichess, CC0. Pezzi: Colin M.L. Burnett, BSD. chess.js: BSD-2. Caratteri Young Serif e Figtree: OFL.
