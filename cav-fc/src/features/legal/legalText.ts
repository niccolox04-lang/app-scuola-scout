// BOZZE da sottoporre a revisione legale e della scuola prima del lancio (D-011, D-025).
// Il contenuto descrive i dati che il database tratta davvero: se lo schema cambia, va aggiornato.
export type LegalDoc = 'privacy' | 'terms';

export interface LegalSection {
  title: string;
  body: string[];
}

export const LEGAL_TITLE: Record<LegalDoc, string> = {
  privacy: 'Informativa privacy',
  terms: 'Termini di utilizzo',
};

export const LEGAL_TEXT: Record<LegalDoc, LegalSection[]> = {
  privacy: [
    { title: 'Titolare del trattamento', body: ['[DA DEFINIRE con la scuola: titolare, contatto e, se previsto, responsabile della protezione dei dati.]'] },
    { title: 'Chi può usare CAV-FC', body: ['La registrazione è riservata a chi ha un indirizzo istituzionale @lcavour.it. Non chiediamo la data di nascita.'] },
    { title: 'Dati trattati', body: [
      'Account: indirizzo email istituzionale, password (conservata dal servizio di autenticazione solo in forma cifrata), data dell’ultimo accesso, versioni dei documenti accettati.',
      'Profilo: nickname e classe.',
      'Partecipazione: pronostici, punti, presenze registrate con QR o codice, voti MVP e ai sondaggi, segnalazioni, richieste di ruolo, risposte alle convocazioni, comunicazioni scritte.',
      'Solo per chi aderisce come giocatore: nome sportivo e dati facoltativi (ruolo secondario, altezza, piede preferito, caratteristiche, presentazione) e, con consenso separato, una fotografia.',
      'Notifiche: avvisi nell’app (cancellati dopo circa 90 giorni quando li segni come letti), preferenze, consensi alle email e coda delle email da inviare.',
      'Sicurezza: registro delle operazioni sensibili e conteggio dei tentativi di check-in.',
    ] },
    { title: 'Cosa è visibile agli altri', body: [
      'La classifica mostra nickname, classe e punti, ed è leggibile anche senza accesso.',
      'Il profilo da giocatore e la fotografia sono visibili solo se li pubblichi tu e se la pubblicazione è stata autorizzata dall’amministrazione.',
      'I voti sono mostrati solo come totali.',
    ] },
    { title: 'Dove sono i dati', body: [
      'Database, autenticazione e file sono gestiti tramite Supabase, in una regione dell’Unione Europea (Irlanda). Le email di accesso (conferma e recupero password) usano il servizio di Supabase; è previsto il passaggio a Brevo. Le email di notifica non sono ancora attive e saranno inviate solo a chi dà il consenso.',
      'Il sito non usa strumenti di profilazione o di analisi pubblicitaria. Nel browser viene conservata la sessione di accesso.',
      'Nel browser (archiviazione locale) restano solo la sessione di accesso e due promemoria che indicano di aver già visto la guida introduttiva. Non usiamo cookie di tracciamento né strumenti di terze parti per misurare l’uso.',
      'Per proteggere i computer condivisi, dopo 30 minuti di inattività la sessione viene chiusa.',
    ] },
    { title: 'Base giuridica, conservazione e minorenni', body: ['[DA DEFINIRE con un professionista: base giuridica, tempi di conservazione, consenso per i minorenni e coinvolgimento dei genitori.]'] },
    { title: 'I tuoi diritti', body: [
      'Puoi ritirare in qualsiasi momento la pubblicazione del profilo, la fotografia e l’adesione come giocatore dall’area giocatore, e i consensi alle email da “Il mio account”.',
      'Puoi chiedere l’eliminazione dell’account da “Il mio account”: il profilo viene nascosto subito e un amministratore completa l’operazione. Vengono cancellati i dati personali; restano, senza nome né email, i movimenti dei punti, il registro di sicurezza, il registro dei consensi e le segnalazioni.',
      'Per accesso, rettifica, tempi di evasione e reclami: [DA DEFINIRE il contatto e i termini].',
    ] },
  ],
  terms: [
    { title: 'Il servizio', body: ['CAV-FC è la piattaforma sportiva dedicata alla squadra del Liceo Classico Cavour. [DA CONFERMARE il rapporto ufficiale con la scuola.]'] },
    { title: 'Account', body: [
      'Usa solo il tuo indirizzo istituzionale e non condividere la password.',
      'Il nickname e la classe si impostano una volta; le correzioni passano dall’amministrazione.',
    ] },
    { title: 'Comportamento', body: [
      'Sono vietati contenuti offensivi, discriminatori o che espongano altre persone.',
      'Sono vietate presenze registrate per altri, account multipli e tentativi di manipolare punti o voti.',
    ] },
    { title: 'Punti e classifiche', body: ['I punti non hanno valore economico e non danno diritto a premi in denaro. Non sono consentite scommesse. Lo staff può annullare punti ottenuti in modo scorretto, indicando il motivo.'] },
    { title: 'Sospensione', body: ['L’amministrazione può sospendere un account che viola queste regole. [DA DEFINIRE come presentare ricorso.]'] },
  ],
};
