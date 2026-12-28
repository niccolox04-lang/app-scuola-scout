import { useState } from "react";
import { Mark, Wordmark, Icon } from "./ui/Logo";
import LoadingBar from "./ui/LoadingBar";
import type { Sync } from "./storage/useSync";
import { LegalLinks } from "./Legal";
import EmailAuth from "./ui/EmailAuth";

const FEATS: [string, string, string][] = [["path", "Percorso a livelli", "40 lezioni per lingua, dall'alfabeto ai testi d'autore, con esercizi e ripassi."], ["book", "Gramma e Lectio", "Due tutor in chat: grammatica e letteratura. Chiedi, fatti interrogare, allega i tuoi appunti."], ["lang", "Traduzione guidata", "Carica una foto, un PDF o un testo: analisi parola per parola e correzione della tua versione."], ["compass", "Lessico ed etimologie", "Mentre traduci riscopri da dove vengono le parole che usi ogni giorno."]];

// Anteprima del sito + accesso obbligatorio (si entra nell'app solo con un account).
export default function Landing({ sync }: { sync: Sync }) {
  const [e, setE] = useState(""), [p, setP] = useState(""), [mode, setMode] = useState<"in" | "up">("in"), [busy, setBusy] = useState<string | null>(null), [age, setAge] = useState(false);
  const run = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f(); } finally { setBusy(null); } };
  return (
    <div className="app lp" style={{ ["--accent" as string]: "var(--grc)" }}>
      <LoadingBar />
      <header className="lp-top"><div className="flex items-center gap-2.5"><Mark size={34} /><Wordmark /></div><a href="#accedi" className="lp-link">Accedi</a></header>
      <section className="lp-hero">
        <div className="lp-copy">
          <p className="lp-eyebrow">Greco antico · Latino</p>
          <h1>Impara a leggere i classici. <em>Davvero.</em></h1>
          <p className="lp-sub">Lezioni a livelli, due tutor in chat, traduzione da foto o PDF e l'etimologia delle parole che incontri. Tutto collegato, in un solo posto.</p>
          <a href="#accedi" className="lp-cta">Inizia gratis</a>
        </div>
        <div className="lp-preview" aria-hidden="true">
          <div className="lp-win"><div className="lp-nodes"><span data-s="done">✓</span><span data-s="open" data-cur="true" style={{ marginLeft: 46 }}>2</span><span data-s="locked" style={{ marginLeft: 12 }}>3</span></div>
            <div className="lp-bub me">Spiegami l'ablativo assoluto</div><div className="lp-bub ai">È un participio concordato con un nome in ablativo… <b>✔ fonte verificata</b></div>
            <div className="lp-chip"><b>cultura</b> · da <i>colere</i> «coltivare»</div></div>
        </div>
      </section>
      <section className="lp-feats">{FEATS.map(([ic, t, d]) => <article key={t} className="lp-feat"><span className="lp-ic"><Icon n={ic as never} size={22} /></span><h3>{t}</h3><p>{d}</p></article>)}</section>
      <section id="accedi" className="lp-login"><h2>Entra in CΛV Classics</h2><p className="lp-note">Usa la tua email istituzionale per registrarti; poi ti basterà accedere.</p><EmailAuth sync={sync} /></section>
      <footer className="lp-foot"><LegalLinks /><br />Progetto indipendente di uno studente per gli studenti del Liceo Classico Cavour, non ufficiale della scuola. I testi originali sono in pubblico dominio e vanno verificati sull'edizione critica. Le risposte dei tutor sono generate dall'AI.</footer>
    </div>);
}
