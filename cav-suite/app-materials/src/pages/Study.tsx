import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { toast } from "../lib/toast";
import { scheduleAfter, ymd } from "../lib/flashcards";
import { Pomodoro } from "../components/Pomodoro";
import { CAV_ARENA_URL } from "../lib/format";

type Card = { id: string; domanda: string; risposta: string; scatola: number; prossima: string };

export function Study() {
  const [due, setDue] = useState<Card[]>([]);
  const [boxes, setBoxes] = useState<number[]>([0, 0, 0, 0, 0]);
  const [i, setI] = useState(0);
  const [show, setShow] = useState(false);
  const [ok, setOk] = useState(0);
  const [ko, setKo] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const today = ymd(new Date());
    const [d, all] = await Promise.all([
      supabase.from("materiali_flashcard").select("id,domanda,risposta,scatola,prossima").lte("prossima", today).order("prossima").limit(50),
      supabase.from("materiali_flashcard").select("scatola").limit(2000),
    ]);
    if (d.error || all.error) toast("Non riesco a caricare le flashcard", "err");
    setDue((d.data ?? []) as Card[]);
    const counts = [0, 0, 0, 0, 0];
    for (const r of (all.data ?? []) as { scatola: number }[]) {
      if (r.scatola >= 1 && r.scatola <= 5) counts[r.scatola - 1] += 1;
    }
    setBoxes(counts);
    setI(0);
    setShow(false);
    setOk(0);
    setKo(0);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function rate(correct: boolean) {
    const c = due[i];
    if (!c || busy) return;
    setBusy(true);
    const next = scheduleAfter(c.scatola, correct);
    const { error } = await supabase.from("materiali_flashcard").update(next).eq("id", c.id);
    setBusy(false);
    if (error) return toast(error.message, "err");
    if (correct) setOk((x) => x + 1);
    else setKo((x) => x + 1);
    setShow(false);
    setI((x) => x + 1);
  }

  const total = boxes.reduce((a, b) => a + b, 0);
  const finished = !loading && due.length > 0 && i >= due.length;

  let main;
  if (loading) {
    main = <div className="skeleton" style={{ minHeight: 260 }} aria-busy="true" />;
  } else if (due.length === 0) {
    main = (
      <div className="card empty">
        <span className="empty-icon" aria-hidden="true">🎉</span>
        <h3>Niente da ripassare oggi</h3>
        <p className="muted">
          {total ? "Torna domani: ripassare al momento giusto è più efficace." : "Crea le prime flashcard da un materiale in formato testo o PDF."}
        </p>
        {!total && <a className="btn btn-sm" href="#/library">Vai alla biblioteca</a>}
      </div>
    );
  } else if (finished) {
    main = (
      <div className="card empty">
        <span className="empty-icon" aria-hidden="true">✅</span>
        <h3>Sessione completata</h3>
        <p className="muted">Ricordate: {ok} · Da rivedere: {ko}</p>
        <button className="btn btn-sm" onClick={load}>Ricomincia</button>
      </div>
    );
  } else {
    const c = due[i];
    main = (
      <div className="card flashcard">
        <div className="flash-meta">
          <span className="chip">Scatola {c.scatola}</span>
          <span className="muted small">{i + 1} di {due.length}</span>
        </div>
        <p className="flash-q">{c.domanda}</p>
        {show && <p className="flash-a">{c.risposta}</p>}
        {show ? (
          <div className="flash-actions">
            <button className="btn btn-ghost" disabled={busy} onClick={() => rate(false)}>Ho sbagliato</button>
            <button className="btn" disabled={busy} onClick={() => rate(true)}>Ricordato</button>
          </div>
        ) : (
          <button className="btn btn-big" onClick={() => setShow(true)}>Mostra risposta</button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h2 className="title-grad small-title">Studia</h2>
        <p className="muted">Ripasso con le flashcard: quelle che sbagli tornano subito, quelle che ricordi si allontanano.</p>
      </div>
      <div className="split">
        <div className="stack">{main}</div>
        <aside className="stack">
          <section className="card cav-cta">
            <h3>Verifica le tue competenze</h3>
            <p className="muted small">Quiz su Cav Arena, l'app creata per il Cavour.</p>
            <a className="btn btn-big" href={CAV_ARENA_URL} target="_blank" rel="noopener noreferrer">🎯 Verifica le tue competenze su Cav Arena</a>
          </section>
          <Pomodoro />
          <section className="card">
            <h3>Le tue flashcard</h3>
            <div className="stats-grid">
              {boxes.map((n, k) => (
                <div key={k} className="stat"><strong>{n}</strong><span>Scatola {k + 1}</span></div>
              ))}
            </div>
            <p className="muted small">In totale {total}. Più alta è la scatola, più la carta è ricordata bene.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
