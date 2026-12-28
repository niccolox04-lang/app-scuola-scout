import { Icona } from '../ui/Icona.tsx';

export default function Privacy() {
  return <article className="testo"><button type="button" className="tondo" aria-label="Indietro" onClick={() => (history.length > 1 ? history.back() : close())}><Icona n="dietro" /></button><h1>Privacy</h1>
    <p className="nota">Bozza da far approvare alla scuola prima dell'apertura. Titolare del trattamento e contatti vanno completati dal Liceo Cavour.</p>
    <h2>Che cosa conserviamo</h2><ul><li>La tua email di scuola: serve per entrare e non la vede nessun altro utente.</li><li>Nickname, avatar, anno e sezione: li scegli tu e li vedono gli altri iscritti.</li><li>Lezioni, tattiche, partite, punteggi e giorni di allenamento.</li><li>Le segnalazioni, visibili solo a chi gestisce l'app.</li></ul>
    <h2>Che cosa non facciamo</h2><ul><li>Niente pubblicità, niente statistiche di terze parti, niente vendita di dati.</li><li>Niente messaggi liberi tra studenti: in partita ci sono solo frasi già pronte.</li></ul>
    <h2>L'allenatore IA</h2><p>Quando chiedi un commento a Camillo, un servizio esterno di intelligenza artificiale riceve la posizione, le mosse e il testo della tua domanda. Non riceve nome, nickname, classe o email. Non scrivere dati personali nelle domande. L'IA può sbagliare.</p>
    <h2>Chi ci aiuta</h2><p>Supabase conserva i dati su server nell'Unione Europea, Netlify ospita il sito, Brevo spedisce le email di conferma. Se accendi gli avvisi, passano dal servizio del tuo browser (Google, Apple, Mozilla o Microsoft): riceve solo un segnale vuoto, senza nomi né mosse. L'elenco dei servizi IA attivi lo tiene chi gestisce l'app.</p>
    <h2>Quanto li teniamo</h2><p>Finché hai un account. Quando lo elimini dalle impostazioni, spariscono profilo, progressi e punteggi. Le partite già giocate restano ai tuoi avversari senza il tuo nome.</p>
    <h2>I tuoi diritti</h2><p>Dalle impostazioni puoi vedere, scaricare, correggere e cancellare i tuoi dati in ogni momento, e scegliere di non comparire nelle classifiche.</p>
    <h2>Licenze</h2><p>Motore di gioco <a href="/stockfish/LICENSE.txt">Stockfish</a> (GPLv3). Tattiche dal database libero di Lichess (CC0). Pezzi disegnati da Colin M.L. Burnett (licenza BSD).</p></article>;
}
