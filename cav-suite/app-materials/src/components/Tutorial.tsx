import { useEffect, useState } from "react";

// Tutorial guidato: si apre alla prima visita e si riapre con il pulsante "?"
const KEY = "cav_tutorial_materials_v2";
const PASSO = KEY + "_passo";
const salvato = () => { const n = Number(localStorage.getItem(PASSO)); return n > 0 && n < PASSI.length ? n : 0; };

const PASSI: { icona: string; titolo: string; testo: string }[] = [
  { icona: "📚", titolo: "Benvenuto in Cav Materials", testo: "Qui trovi gli appunti e i materiali di studio della tua sezione e dell'istituto. Tutto in un unico posto." },
  { icona: "🔎", titolo: "Cerca e filtra", testo: "Usa la barra di ricerca per titolo, tag o nome del file. Filtra per materia, tipo di file o sezione. In alto scegli quali materiali vedere." },
  { icona: "⬆️", titolo: "Carica un materiale", testo: "Premi Carica, scegli un file (PDF, immagini, audio, documenti), dai un titolo e una materia, e scegli se mostrarlo solo alla tua sezione o a tutto l'istituto." },
  { icona: "⭐", titolo: "Salva e raccogli", testo: "Metti una stella ai materiali che ti servono (Preferiti) o raccoglili in una Raccolta, per ritrovarli facilmente quando studi." },
  { icona: "🧠", titolo: "Studia con l'assistente", testo: "Da un materiale puoi chiedere un riassunto, uno schema, delle flashcard o un quiz. L'assistente lavora sul testo del file e può sbagliare: verifica sempre." },
];

export function Tutorial() {
  const [aperto, setAperto] = useState(false);
  const [passo, setPasso] = useState(0);

  useEffect(() => {
    if (!localStorage.getItem(KEY)) { setPasso(salvato()); setAperto(true); }
    const apri = () => { setPasso(salvato()); setAperto(true); };
    window.addEventListener("cav-tutorial-open", apri);
    return () => window.removeEventListener("cav-tutorial-open", apri);
  }, []);

  function vai(n: number) {
    localStorage.setItem(PASSO, String(n));
    setPasso(n);
  }

  function chiudi() {
    localStorage.setItem(KEY, "1");
    setAperto(false);
  }

  if (!aperto) return null;
  const p = PASSI[passo];
  const ultimo = passo === PASSI.length - 1;

  return (
    <div className="tut-overlay" role="dialog" aria-modal="true" aria-label="Come si usa Cav Materials" onClick={chiudi}>
      <div className="tut-box" onClick={(e) => e.stopPropagation()}>
        <div className="tut-icona" key={passo}>{p.icona}</div>
        <h2 className="tut-titolo">{p.titolo}</h2>
        <p className="tut-testo">{p.testo}</p>
        <div className="tut-punti" aria-hidden="true">
          {PASSI.map((_, i) => <span key={i} className={`tut-punto ${i === passo ? "on" : ""}`} />)}
        </div>
        <div className="tut-azioni">
          <button className="btn btn-ghost" onClick={chiudi}>Salta</button>
          <div className="tut-avanti">
            {passo > 0 && <button className="btn btn-ghost" onClick={() => vai(passo - 1)}>Indietro</button>}
            {ultimo ? (
              <button className="btn" onClick={() => { vai(0); chiudi(); }}>Ho capito</button>
            ) : (
              <button className="btn" onClick={() => vai(passo + 1)}>Avanti</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
