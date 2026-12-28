// Testi della guida di primo accesso. Devono descrivere solo funzioni che esistono.
export interface TourStep {
  icon: string;
  title: string;
  text: string;
  points?: string[];
}

const ICON = {
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v4M8 20h8',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2',
  star: 'M12 3l2.600 5.600 6 .700-4.500 4.100 1.200 6-5.300-3-5.300 3 1.200-6L3.400 9.300l6-.700z',
  shirt: 'M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 3 0 0 1-8 0z',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.500 8.500l-2 5-5 2 2-5z',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0',
  board: 'M9 4h6v3H9zM9 5.500H5V21h14V5.500h-4M8 12h8M8 16h5',
};

const PLAY: TourStep = {
  icon: ICON.shirt,
  title: 'Giocare è una scelta',
  text: 'Tutti possono tifare. Chi vuole giocare lo chiede dall’Area giocatore.',
  points: [
    'La richiesta viene approvata da un amministratore.',
    'Il profilo si vede in Squadra solo se è autorizzato e lo confermi tu.',
    'La foto richiede un consenso a parte, che puoi revocare.',
  ],
};

export const FANTASY: TourStep = {
  icon: ICON.star,
  title: 'Il Fantacalcio Cavour',
  text: 'Costruisci una squadra virtuale con i giocatori veri del Cavour: è un gioco gratuito, senza soldi né premi.',
  points: [
    'Hai un budget uguale per tutti: ogni giocatore ha un prezzo in crediti.',
    'Scegli titolari e panchina, poi un capitano: i suoi punti valgono di più.',
    'I punti arrivano dagli eventi reali della partita, dopo la convalida dello staff.',
    'Se non sai da dove partire, usa «Suggerisci la squadra». Partecipano solo i giocatori che hanno detto di sì.',
  ],
};

export const FANCAM: TourStep = {
  icon: ICON.compass,
  title: 'Fan-Cam (diretta dagli spalti)',
  text: 'Quando la scuola la autorizza, uno spettatore designato può trasmettere il campo dal telefono.',
  points: [
    'Chi trasmette: fotocamera posteriore, telefono in orizzontale, solo il campo, niente audio.',
    'Chi guarda: apre la partita e sceglie Fan-Cam. È un video a scatti, senza audio, e non viene registrata.',
    'Lo staff e chi trasmette possono fermarla subito; puoi segnalarla in ogni momento.',
    'Funziona solo se un amministratore l’ha attivata e solo per le partite abilitate dallo staff.',
  ],
};

export function guestSteps(): TourStep[] {
  return [
    { icon: ICON.trophy, title: 'Benvenuto in CAV-FC', text: 'La casa della squadra del Liceo Cavour: partite, presenze, pronostici e classifica.' },
    { icon: ICON.mail, title: 'Entra con la mail di scuola', text: 'Serve un indirizzo @lcavour.it.', points: ['Registrati e apri il link di conferma ricevuto per email.', 'Poi scegli nickname e classe.'] },
    { icon: ICON.qr, title: 'Vieni al campo, fai punti', text: 'Alla partita inquadri il QR o scrivi il codice mostrato dallo staff: la presenza verificata vale punti.' },
    { icon: ICON.star, title: 'Pronostica e vota', text: 'Indovina i pronostici, vota il migliore in campo e scala la classifica.' },
    PLAY,
  ];
}

export function memberSteps(nickname: string, roles: { isAdmin: boolean; isStaff: boolean; isCaptain: boolean }): TourStep[] {
  const steps: TourStep[] = [
    { icon: ICON.trophy, title: `Benvenuto, ${nickname}`, text: 'Un giro veloce per capire dove si trova tutto.' },
    { icon: ICON.compass, title: 'Cinque sezioni', text: 'Le trovi nella barra di navigazione.', points: ['Home: prossima partita, punti, calendario e azioni.', 'Partite: cronaca dal vivo, formazioni, statistiche e voto al migliore.', 'Fanta: il Fantacalcio Cavour, gratuito e con crediti virtuali.', 'Classifica: chi ha più punti.', 'Club: la rosa, le comunicazioni e i sondaggi.'] },
    FANTASY,
    { icon: ICON.qr, title: 'Registra la presenza', text: 'Al campo premi il pulsante rosso in Home, poi inquadra il QR o scrivi il codice dello staff. La presenza verificata vale punti.' },
    { icon: ICON.star, title: 'Pronostici e voti', text: 'In Home rispondi ai pronostici aperti; i punti arrivano se indovini. A partita finita voti il migliore in campo.' },
    PLAY,
    { icon: ICON.bell, title: 'Avvisi e account', text: 'La campanella raccoglie convocazioni e novità. In “Il mio account” scegli le preferenze, gestisci i consensi o chiedi l’eliminazione.' },
  ];
  if (roles.isAdmin) steps.push({ icon: ICON.board, title: 'Sei amministratore', text: 'Dalla Console admin approvi ruoli e giocatori, moderi e gestisci le pubblicazioni. Serve il secondo fattore di accesso.' });
  else if (roles.isStaff) steps.push({ icon: ICON.board, title: 'Sei nello staff', text: 'In Area gestione crei le partite, fai convocazioni e formazione, generi il QR delle presenze e registri il risultato.' });
  else if (roles.isCaptain) steps.push({ icon: ICON.board, title: 'Sei capitano', text: 'In Area capitano fai le convocazioni e scrivi alla squadra.' });
  else steps.push({ icon: ICON.board, title: 'Ruoli', text: 'Vuoi essere coach o capitano? Chiedilo da “Il mio ruolo”: decide un amministratore.' });
  return steps;
}
