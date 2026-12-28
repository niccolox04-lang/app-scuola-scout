import type { ReactNode } from "react";
import { CONFIG } from "../config";
import { LEGAL, LEGAL_VERSION, isFinal, type LegalConfig } from "../legal/config";
import { Link } from "./kit";

const V = ({ k, hint }: { k: keyof LegalConfig; hint?: string }) => (LEGAL[k] ? <>{LEGAL[k]}</> : <span className="tbc" title="Da stabilire dalla scuola">DA CONFERMARE{hint ? `: ${hint}` : ""}</span>);
const Tbc = ({ children }: { children: ReactNode }) => <span className="tbc">DA CONFERMARE: {children}</span>;
const d = CONFIG.retentionDays;

export const LEGAL_PAGES = [
  { to: "/legale/privacy", label: "Privacy" }, { to: "/legale/minori", label: "Minori e famiglie" }, { to: "/legale/termini", label: "Regole e termini" },
  { to: "/legale/cookie", label: "Cookie e archiviazione" }, { to: "/sicurezza", label: "Sicurezza" },
];

function Frame({ title, path, children }: { title: string; path: string; children: ReactNode }) {
  return (
    <article className="legal">
      <h1>{title}</h1>
      <nav className="toc" aria-label="Documenti">{LEGAL_PAGES.map((p) => <Link key={p.to} to={p.to} aria-current={p.to === path ? "page" : undefined}>{p.label}</Link>)}</nav>
      {isFinal()
        ? <p><small>Versione {LEGAL_VERSION}. Approvato dal titolare il <V k="approvedOn" />.</small></p>
        : <div className="alert err" role="note" style={{ marginTop: 14 }}><b>Testo non ancora approvato.</b> Le parti evidenziate <span className="tbc">DA CONFERMARE</span> possono essere stabilite solo dalla scuola (titolare del trattamento) con il suo DPO. Finché mancano, il servizio non va usato con dati reali. Versione {LEGAL_VERSION}.</div>}
      {children}
    </article>
  );
}

export function Privacy() {
  return (
    <Frame title="Informativa sulla privacy" path="/legale/privacy">
      <p>Questa informativa spiega, in modo semplice, quali dati usa CAV-Pulse, perché, per quanto tempo e quali diritti hai (artt. 12-14 del Regolamento UE 2016/679, GDPR).</p>
      <h2>1. Chi è responsabile dei tuoi dati</h2>
      <table><tbody>
        <tr><th scope="row">Titolare del trattamento</th><td><V k="controller" hint="soggetto che decide finalità e mezzi" /></td></tr>
        <tr><th scope="row">Contatto del titolare</th><td><V k="controllerContact" /></td></tr>
        <tr><th scope="row">Responsabile della protezione dei dati (DPO)</th><td><V k="dpo" /> · <V k="dpoContact" /></td></tr>
        <tr><th scope="row">Responsabili del trattamento</th><td><V k="processors" hint="hosting, database, eventuali altri fornitori, e dove sono i dati" /></td></tr>
      </tbody></table>
      <h2>2. Quali dati usiamo</h2>
      <table><thead><tr><th>Dato</th><th>A cosa serve</th><th>Chi lo vede</th></tr></thead><tbody>
        <tr><td>Email e password (conservata solo come impronta cifrata)</td><td>Creare l'account e accedere</td><td>Solo il sistema di accesso. Mai gli altri utenti, mai la moderazione.</td></tr>
        <tr><td>Nome casuale assegnato, sede, ruolo</td><td>Permessi e identificazione nel servizio</td><td>Solo tu; il personale vede il ruolo</td></tr>
        <tr><td>Segnalazioni, proposte, immagini (facoltative)</td><td>Raccogliere problemi e idee</td><td>Dopo il controllo umano, il testo è pubblico <b>senza autore</b>. Le segnalazioni riservate le vede solo la moderazione, senza l'autore.</td></tr>
        <tr><td>Sostegni e richieste di collaborazione</td><td>Misurare l'interesse e coordinare</td><td>Solo tu il tuo; gli altri vedono solo un conteggio</td></tr>
        <tr><td>Registro delle operazioni di moderazione e amministrazione</td><td>Sicurezza e responsabilità</td><td>Solo l'amministrazione</td></tr>
        <tr><td>Dati tecnici minimi (limiti di frequenza, esito dei tentativi di accesso)</td><td>Prevenire abusi e intrusioni</td><td>Solo il sistema</td></tr>
      </tbody></table>
      <p><b>Cosa non raccogliamo:</b> nome e cognome, classe, numero di telefono, posizione, metadati delle foto (vengono eliminati), strumenti di tracciamento o pubblicità.</p>
      <h2>3. Perché e su quale base giuridica</h2>
      <table><thead><tr><th>Finalità</th><th>Base giuridica</th></tr></thead><tbody>
        <tr><td>Gestire il servizio di partecipazione studentesca</td><td><V k="legalBasis" hint="di norma, per una scuola pubblica, compito di interesse pubblico (art. 6.1.e); il consenso non è usato come scorciatoia" /></td></tr>
        <tr><td>Moderare i contenuti e prevenire abusi</td><td><V k="legalBasis" /></td></tr>
        <tr><td>Garantire la sicurezza del servizio (accessi, registro)</td><td><V k="legalBasis" hint="interesse legittimo o obbligo di sicurezza, secondo valutazione del titolare" /></td></tr>
      </tbody></table>
      <h2>4. Quanto tempo conserviamo i dati</h2>
      <ul>
        <li>Segnalazioni ritirate o respinte: {d.rejectedOrWithdrawn} giorni, poi eliminate (con le relative immagini).</li>
        <li>Registro delle operazioni: {d.auditLogs} giorni.</li>
        <li>Dati tecnici dei limiti di frequenza: {d.rateEvents} giorni.</li>
        <li>Account e altri contenuti: finché l'account esiste; se lo cancelli, le bozze e le segnalazioni riservate vengono eliminate e i contenuti già pubblici perdono ogni collegamento con te.</li>
      </ul>
      <p><V k="retentionNote" hint="conferma dei tempi sopra indicati, che sono provvisori" /></p>
      <h2>5. Con chi condividiamo i dati</h2>
      <p>Non vendiamo né cediamo i dati. Possono trattarli solo i fornitori tecnici designati dal titolare (vedi punto 1), con vincoli scritti. Non sono previsti trasferimenti fuori dallo Spazio economico europeo: <Tbc>conferma del titolare in base ai fornitori scelti</Tbc>. L'intelligenza artificiale è facoltativa e al momento usa solo regole locali: nessun testo viene inviato a servizi esterni.</p>
      <h2>6. I tuoi diritti</h2>
      <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità e opporti al trattamento. In CAV-Pulse puoi già <b>scaricare i tuoi dati</b> e <b>cancellare il tuo account</b> da <Link to="/info">Regole e privacy</Link>. Per le altre richieste scrivi al contatto del titolare o del DPO. Rispondiamo entro un mese. Hai sempre diritto di fare reclamo al Garante per la protezione dei dati personali (garanteprivacy.it).</p>
      <p>Per tutelarti, nessuno può risalire all'autore di una segnalazione dall'interfaccia: se ci chiedi i tuoi dati, la verifica è fatta da chi gestisce tecnicamente il servizio, con registrazione dell'accesso.</p>
      <h2>7. Decisioni automatiche e IA</h2>
      <p>Nessuna decisione che ti riguarda è presa in modo solo automatico. I controlli automatici sul testo (per esempio nomi di persone o contatti) bloccano l'invio e ti chiedono di correggere; ogni contenuto è poi letto da una persona. L'IA, se attivata, serve solo a riformulare o riassumere: non giudica se una segnalazione è vera, non assegna colpe, non decide priorità.</p>
      <h2>8. Se qualcuno è in pericolo</h2>
      <p>CAV-Pulse non è un servizio di emergenza e non è adatto a segnalare pericoli immediati. Rivolgiti subito a un adulto di riferimento a scuola o ai numeri di emergenza. <Tbc>procedura di tutela della scuola, da indicare qui</Tbc></p>
      <h2>9. Modifiche</h2>
      <p>Se questa informativa cambia, la nuova versione compare qui con la data. Le modifiche importanti ti vengono segnalate nell'app.</p>
    </Frame>
  );
}

export function Minors() {
  return (
    <Frame title="Informativa per studenti minorenni e famiglie" path="/legale/minori">
      <h2>In breve, per te</h2>
      <ul>
        <li>Nessuno vede che cosa hai scritto con il tuo nome: né i compagni, né la moderazione.</li>
        <li>Scrivi di situazioni e luoghi, mai di persone. Se citi una persona, il testo viene bloccato.</li>
        <li>Non ti chiediamo nome, cognome, classe o telefono.</li>
        <li>Puoi cancellare il tuo account quando vuoi.</li>
        <li>Se qualcuno sta male o è in pericolo, parlane subito con un adulto: questo servizio non è per le emergenze.</li>
      </ul>
      <h2>Per i genitori e chi esercita la responsabilità genitoriale</h2>
      <p>CAV-Pulse permette agli studenti di segnalare problemi della scuola e proporre miglioramenti in modo pseudonimo. Il trattamento dei dati è descritto nell'<Link to="/legale/privacy">informativa privacy</Link>. Il servizio è promosso con la scuola; è la scuola, come titolare, a decidere se e come attivarlo.</p>
      <table><tbody>
        <tr><th scope="row">Età minima e regole per i più giovani</th><td><V k="minAge" hint="soglia di età, eventuale coinvolgimento delle famiglie e modalità" /></td></tr>
        <tr><th scope="row">A chi rivolgersi</th><td><V k="controllerContact" /> · <V k="dpoContact" /></td></tr>
      </tbody></table>
      <p>Non vengono mostrati ad altri né autore, né classe, né dati di salute. Se ritieni che i dati di un minore siano stati trattati in modo non corretto, puoi chiedere accesso e cancellazione come indicato nell'informativa e rivolgerti al Garante.</p>
    </Frame>
  );
}

export function Terms() {
  return (
    <Frame title="Regole di partecipazione e termini d'uso" path="/legale/termini">
      <h2>Che cos'è CAV-Pulse</h2>
      <p>Uno spazio per trasformare segnalazioni in problemi riconosciuti, proposte, iniziative e risultati. Non è un social network, non è un forum e <b>non rappresenta la scuola</b>: nessuna risposta qui è una comunicazione ufficiale del Liceo.</p>
      <h2>Cosa puoi fare</h2>
      <ul><li>Segnalare un problema della vita scolastica (anche in modalità riservata).</li><li>Sostenere proposte altrui: il sostegno esprime interesse, non è un voto e non obbliga nessuno.</li><li>Scrivere proposte e offrirti per collaborare.</li><li>Segnalare un contenuto che viola le regole.</li></ul>
      <h2>Cosa non puoi fare</h2>
      <ul><li>Nominare, descrivere o accusare persone (compagni, docenti, personale), neppure in modo indiretto.</li><li>Pubblicare contatti, link, dati di salute, classi, fotografie di persone.</li><li>Insultare, minacciare, discriminare o diffondere falsità.</li><li>Creare più account, aggirare i limiti o provare ad accedere ai dati di altri.</li><li>Usare il servizio per comunicazioni commerciali o estranee alla vita scolastica.</li></ul>
      <h2>Come funziona la moderazione</h2>
      <ol><li>Il testo passa un controllo automatico che blocca i dati personali più evidenti.</li><li>Una persona della moderazione lo legge: può approvarlo, chiedere modifiche o respingerlo, sempre con un motivo scritto.</li><li>La moderazione non vede chi ha scritto e non decide se una segnalazione sia vera: valuta solo se rispetta le regole.</li><li>Più segnalazioni simili possono essere raggruppate in un problema, solo da una persona e mai in automatico.</li></ol>
      <h2>Conseguenze e contestazioni</h2>
      <p>Un uso scorretto può portare a segnalazioni respinte e, nei casi ripetuti o gravi, alla sospensione temporanea dell'account (da 1 a 90 giorni <Tbc>durata e procedura da approvare dal Dirigente</Tbc>). La moderazione agisce sull'account senza conoscere l'identità reale. Puoi contestare una decisione scrivendo al contatto indicato nell'informativa.</p>
      <h2>Account</h2>
      <p>Sei responsabile della riservatezza della tua password. Non condividerla. Usa il secondo fattore se vuoi più protezione. Il personale lo deve usare.</p>
      <h2>Disponibilità e responsabilità</h2>
      <p>Il servizio è offerto così com'è, senza garanzia di disponibilità continua. Titolare e gestore non rispondono dei contenuti degli utenti oltre quanto previsto dalla legge. <Tbc>clausole di responsabilità e legge applicabile, a cura della scuola o di un consulente legale</Tbc></p>
    </Frame>
  );
}

export function Cookies() {
  return (
    <Frame title="Cookie e archiviazione sul dispositivo" path="/legale/cookie">
      <p>CAV-Pulse <b>non usa cookie di tracciamento, pubblicità, statistiche di terze parti o strumenti che ti seguono</b>. Salva sul tuo dispositivo solo ciò che serve a farlo funzionare o a ricordare le tue scelte. Per questo tipo di archiviazione tecnica la normativa non richiede un consenso preventivo, ma ti informiamo qui.</p>
      <table><thead><tr><th>Che cosa</th><th>A cosa serve</th><th>Durata</th></tr></thead><tbody>
        <tr><td>Sessione di accesso (archiviazione di sessione)</td><td>Tenerti collegato mentre usi il servizio</td><td>Fino alla chiusura della scheda, al massimo {CONFIG.sessionHours} ore</td></tr>
        <tr><td>Preferenze di aspetto (tema, testo grande)</td><td>Ricordare le tue scelte</td><td>Finché non le cambi</td></tr>
        <tr><td>«Prima volta qui» e ultima novità letta</td><td>Non ripeterti avvisi già visti</td><td>Finché non cancelli i dati del sito</td></tr>
        <tr><td>Dati dimostrativi (solo ambiente di prova)</td><td>Far funzionare la demo senza server</td><td>Finché non li azzeri da Regole e privacy</td></tr>
      </tbody></table>
      <p>I caratteri tipografici sono ospitati dal servizio stesso: nessuna richiesta a fornitori esterni di font. Puoi cancellare questi dati in qualsiasi momento dalle impostazioni del browser.</p>
    </Frame>
  );
}

export function Security() {
  return (
    <Frame title="Sicurezza" path="/sicurezza">
      <p>Le persone che usano CAV-Pulse sono studenti, spesso minorenni: per questo la sicurezza è una funzione del prodotto, non un'aggiunta. Questa pagina dice con trasparenza cosa abbiamo fatto, cosa devi fare tu e come segnalarci un problema.</p>
      <h2>Come proteggiamo i dati</h2>
      <table><thead><tr><th>Area</th><th>Misura</th></tr></thead><tbody>
        <tr><th scope="row">Identità degli autori</th><td>Progettata per non emergere mai: le viste pubbliche non contengono l'autore, chi sostiene o chi collabora. Non esiste alcuna funzione di svelamento. Date arrotondate al giorno, nessun conteggio che possa identificare poche persone.</td></tr>
        <tr><th scope="row">Accesso ai dati</th><td>Autorizzazione controllata <b>ad ogni operazione</b> nel servizio e, in produzione, anche nel database (regole di riga su ogni tabella). Un ruolo è letto di nuovo a ogni richiesta, mai fidato dal browser.</td></tr>
        <tr><th scope="row">Password</th><td>Almeno 12 caratteri, rifiuto di password comuni o legate all'email, conservate solo come impronta con salatura (PBKDF2-SHA-256, 600.000 iterazioni). Mai visibili a nessuno, nemmeno agli amministratori.</td></tr>
        <tr><th scope="row">Accesso e recupero</th><td>Email da confermare; collegamenti monouso con scadenza (30 minuti per il recupero); risposte uguali per account esistenti e inesistenti; blocco temporaneo dopo tentativi ripetuti; dopo un cambio password tutte le sessioni si chiudono.</td></tr>
        <tr><th scope="row">Verifica in due passaggi</th><td>Obbligatoria per moderatori, referenti e amministratori; facoltativa per gli studenti. Codici a tempo standard (TOTP) e codici di recupero monouso. In produzione il database rifiuta ogni privilegio al personale senza secondo fattore.</td></tr>
        <tr><th scope="row">Contenuti</th><td>Controlli automatici su email, telefoni, link, codici fiscali, nomi di persone e dati sensibili; revisione umana prima della pubblicazione; testo sempre mostrato come testo, mai come codice.</td></tr>
        <tr><th scope="row">Immagini</th><td>Solo JPEG, PNG, WebP; tipo verificato sui byte, non sul nome; peso limitato; ricodificate per eliminare i metadati; in produzione in uno spazio privato, mai pubblico.</td></tr>
        <tr><th scope="row">Abusi</th><td>Limiti di frequenza su ogni creazione, rilevazione dei duplicati, sospensioni con motivazione, registro delle operazioni che non si può modificare.</td></tr>
        <tr><th scope="row">Browser</th><td>Politica di sicurezza dei contenuti restrittiva, divieto di incorporare il sito in altre pagine, nessuna chiave segreta nel codice del browser, nessuna dipendenza da script esterni.</td></tr>
        <tr><th scope="row">Dati personali</th><td>Si raccoglie il minimo; cancellazione automatica dei dati scaduti; esportazione e cancellazione dell'account a richiesta.</td></tr>
        <tr><th scope="row">IA</th><td>Facoltativa e disattivata verso l'esterno. Non riceve segnalazioni riservate né dati personali; l'output è controllato e mai inviato in automatico.</td></tr>
      </tbody></table>
      <h2>Cosa puoi fare tu</h2>
      <ul><li>Usa una password lunga (una frase) che non usi altrove, e un gestore di password se puoi.</li><li>Attiva la verifica in due passaggi da <Link to="/account">Account e sicurezza</Link>.</li><li>Non condividere mai la password o i codici, nemmeno con chi dice di far parte della scuola: nessuno dello staff te li chiederà.</li><li>Esci dall'account sui dispositivi condivisi.</li><li>Diffida di messaggi che ti chiedono di accedere da un collegamento: apri sempre il sito dal suo indirizzo.</li></ul>
      <h2>Come segnalare una vulnerabilità</h2>
      <p>Se trovi un problema di sicurezza, scrivi a <V k="securityContact" hint="indirizzo di contatto per la sicurezza" /> descrivendo cosa hai visto e come riprodurlo. Ti chiediamo di non accedere a dati altrui, non danneggiare il servizio, non diffondere il problema prima della correzione e non usare dati personali reali per le prove. Conferma di ricezione entro pochi giorni lavorativi.</p>
      <h2>Se avviene un incidente</h2>
      <ol><li>Contenimento immediato (blocco degli account o delle funzioni coinvolte, rotazione dei segreti).</li><li>Valutazione del rischio per le persone, con particolare cautela per i minori.</li><li>Avviso al titolare, che decide la notifica al Garante entro 72 ore e la comunicazione agli interessati, quando richiesto (artt. 33 e 34 GDPR).</li><li>Registro di ogni violazione, correzione e verifica successiva.</li></ol>
      <h2>Stato delle verifiche</h2>
      <p>Le misure descritte sono verificate da test automatici (permessi, regole del database su PostgreSQL reale, password, codici a tempo, recupero, contrasti e accessibilità). <b>Non c'è ancora stato un collaudo indipendente di sicurezza</b>: è consigliato prima della messa in uso e dopo il collegamento al servizio definitivo.</p>
    </Frame>
  );
}

export function LegalRouter({ part }: { part: string }) {
  return part === "minori" ? <Minors /> : part === "termini" ? <Terms /> : part === "cookie" ? <Cookies /> : part === "sicurezza" ? <Security /> : <Privacy />;
}
