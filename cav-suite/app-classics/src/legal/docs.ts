export type LegalDoc = { title: string; sections: [string, string][] };
export const DOCS: Record<string, LegalDoc> = {
  regole: { title: "Regole della sezione Ripetizioni (bozza)", sections: [
    ["Cos'è", "Una bacheca in cui studenti del Cavour che danno ripetizioni di latino e greco (tutor) possono farsi trovare, e chi cerca aiuto può scrivere loro in una chat anonima. L'app mette in contatto: non è parte degli accordi tra le persone, non gestisce pagamenti, non seleziona né certifica competenza o identità dei tutor. Un profilo «approvato» ha solo superato un controllo di base."],
    ["Anonimato e contatti", "In chat si usano alias. Per sicurezza il sistema blocca email, telefoni, link e social finché entrambi non acconsentono, con l'apposito pulsante, a scambiare i contatti. Fallo solo se te la senti. Se sei minorenne parlane prima con un genitore."],
    ["Se sei minorenne", "Per incontrarvi scegliete luoghi pubblici o la scuola, se consentito, e informa un genitore. Non condividere mai indirizzo di casa, foto o dati personali con chi non conosci. Nessuno può chiederti di tenere segreti gli incontri."],
    ["Comportamento", "Vietati: molestie, minacce, insulti, discriminazioni, contenuti sessuali o inadatti, richieste di denaro anticipate o fuori dagli accordi, pubblicità, spam, falsa identità, richieste di fare i compiti o verifiche al posto di altri."],
    ["Segnalare e bloccare", "In ogni chat puoi segnalare un comportamento e chiudere la conversazione. Le segnalazioni sono esaminate da chi gestisce il servizio, che può sospendere profili e account."],
    ["Compensi e tasse", "Prezzi e modalità sono concordati liberamente tra le persone, fuori dall'app. Chi riceve compensi è l'unico responsabile degli obblighi fiscali e di legge che ne derivano."],
    ["Emergenze", "Se tu o qualcuno siete in pericolo chiama il 112. Per i minori il Telefono Azzurro risponde al 19696."],
  ] },
};
