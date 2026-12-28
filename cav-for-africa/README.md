# Cavour for Africa — esperienza immersiva

Web app statica: si entra nel Liceo Cavour, si attraversa l'atrio e si esplora la bancarella solidale.
Non è un negozio online: niente carrello, pagamenti, account o backend.

## Avvio

Serve Node.js 20.19 o più recente.

```
npm install
npm run dev        # sviluppo
npm run build      # controllo dei tipi e build in dist/
npm run preview    # prova la build
```

## Pubblicazione su Netlify

- **Da repository Git:** collega il repository; `netlify.toml` imposta già comando (`npm run build`) e cartella (`dist`).
- **A mano:** esegui `npm run build` e trascina la cartella `dist` nella pagina *Deploys* di Netlify.

## Modificare il catalogo

Tutti i testi dei prodotti sono in `src/data/products.ts`.
`price` e `provenance` compaiono nella scheda solo se compilati: vanno inseriti solo se verificati.
Per aggiungere un prezzo, avvolgi la voce del prodotto così:

```ts
{ ...p('borsa-rossa', 'borse', 'Tracolla in cuoio rosso', '…', ['lei']), price: '…' },
```

Dopo una modifica di questo tipo la riga non inizia più con `p(`, quindi `check_catalog.py` non la conta.

Nomi e descrizioni sono una prima catalogazione fatta guardando le foto: conviene che chi gestisce la bancarella la rilegga.

## Fotografie

- `assets/originals/` — le 17 foto della bancarella, la facciata e l'interno, mai modificate.
- `tools/crops.json` — per ogni oggetto, la foto di origine e la sagoma di ritaglio.
- `python -I tools/prepare_assets.py` — rigenera le immagini web in `public/img/` (serve Pillow). Sono già incluse: la build non richiede Python.
- `python -I tools/check_catalog.py` — controlla che ogni prodotto abbia immagini e un posto nella scena.
- `assets/contact-sheet.jpg` e `assets/controllo-ritagli.jpg` — per riconoscere foto e ritagli.

## Aggiungere o spostare un oggetto

1. Sagoma in `tools/crops.json`, poi `prepare_assets.py`.
2. Scheda in `src/data/products.ts`.
3. Posizione in `src/three/layout.ts`.

## Struttura

```
src/components/  schermate e pannelli (facciata, scheda, regali, foto)
src/three/       atrio, bancarella, camera
src/data/        catalogo
src/lib/         navigazione, raccolta, rilevamento del dispositivo
```

## Accessibilità e dispositivi

- Senza WebGL (o aggiungendo `?leggera` all'indirizzo) si usa la visita fotografica.
- Sui dispositivi meno potenti si riducono risoluzione ed effetti.
- Con `prefers-reduced-motion` le animazioni sono disattivate.
- Ogni oggetto è raggiungibile anche dalle miniature sotto la scena e da «Trova un regalo».

## Prima di pubblicare

- **Persone riconoscibili:** le foto `…12-27-03_1` e `…12-27-05_1` mostrano dei volti e compaiono intere nella galleria. Serve il loro consenso (dei genitori se minorenni); altrimenti vanno ritagliate o tolte.
- **Facciata:** la foto è di soli 274×184 pixel. Con uno scatto proprio ad alta risoluzione la prima schermata migliora molto. Se l'immagine attuale viene da un servizio di mappe, verificane i diritti d'uso. Per sostituirla: `assets/originals/facciata.jpeg`, poi `prepare_assets.py` (il punto di zoom sul portone è in `src/styles.css`, `.ext-photo img`).
- **Atrio:** è una ricostruzione scenografica, non un rilievo dell'edificio.
