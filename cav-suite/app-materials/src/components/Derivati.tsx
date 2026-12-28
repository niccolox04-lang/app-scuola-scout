import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { toast } from "../lib/toast";
import { fmtDate } from "../lib/format";
import {
  cleanCards, cleanQuiz, cleanRiassunto, cleanSchema,
  type QuizQ, type SchemaNode, type Tipo,
} from "../lib/derivati";

type Row = {
  id: string; tipo: Tipo; titolo: string; contenuto: unknown;
  owner_id: string; verificato_da: string | null; nascosto: boolean; created_at: string;
};

const ETICHETTA: Record<Tipo, string> = {
  riassunto: "📝 Riassunto", schema: "🗺️ Schema", flashcard: "🧠 Flashcard", quiz: "❓ Quiz",
};

export function Derivati({ materialId, uid, ruolo, reloadKey }: {
  materialId: string; uid: string; ruolo: string; reloadKey: number;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const isStaff = ruolo === "docente" || ruolo === "admin";
  const isAdmin = ruolo === "admin";

  async function load() {
    const { data, error } = await supabase
      .from("materiali_derivati")
      .select("id,tipo,titolo,contenuto,owner_id,verificato_da,nascosto,created_at")
      .eq("materiale_id", materialId)
      .order("created_at", { ascending: false });
    if (error) toast("Non riesco a caricare i materiali di studio", "err");
    const list = (data ?? []) as Row[];
    setRows(list);
    const ids = [...new Set(list.map((r) => r.owner_id))];
    if (ids.length) {
      const pn = await supabase.from("materiali_profili_pubblici").select("id,nome,cognome_iniziale").in("id", ids);
      setNames(Object.fromEntries((pn.data ?? []).map((p: any) => [p.id, `${p.nome} ${p.cognome_iniziale}`])));
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [materialId, reloadKey]);

  async function remove(id: string) {
    if (!confirm("Eliminare questo materiale di studio?")) return;
    const { error } = await supabase.from("materiali_derivati").delete().eq("id", id);
    if (error) return toast(error.message, "err");
    toast("Materiale eliminato", "ok");
    load();
  }

  async function toggleVerify(r: Row) {
    const { error } = await supabase
      .from("materiali_derivati")
      .update({ verificato_da: r.verificato_da ? null : uid })
      .eq("id", r.id);
    if (error) return toast(error.message, "err");
    toast(r.verificato_da ? "Verifica rimossa" : "Contenuto verificato", "ok");
    load();
  }

  async function toggleHide(r: Row) {
    const { error } = await supabase.from("materiali_derivati").update({ nascosto: !r.nascosto }).eq("id", r.id);
    if (error) return toast(error.message, "err");
    load();
  }

  async function importaFlashcard(r: Row) {
    let cards: { domanda: string; risposta: string }[];
    try {
      cards = cleanCards(r.contenuto);
    } catch (e) {
      return toast((e as Error).message, "err");
    }
    const { error } = await supabase.from("materiali_flashcard").insert(
      cards.map((c) => ({ owner_id: uid, materiale_id: materialId, domanda: c.domanda, risposta: c.risposta }))
    );
    if (error) return toast(error.message, "err");
    toast(`${cards.length} flashcard aggiunte a Studia`, "ok");
  }

  // Il contenuto viene validato di nuovo prima di essere mostrato: non ci si fida di ciò che arriva dal database
  function corpo(r: Row) {
    try {
      if (r.tipo === "riassunto") return <p className="derivato-text">{cleanRiassunto(r.contenuto)}</p>;
      if (r.tipo === "schema") return <SchemaView nodi={cleanSchema(r.contenuto).nodi} />;
      if (r.tipo === "flashcard") {
        const cards = cleanCards(r.contenuto);
        return (
          <div className="stack">
            {cards.map((c, i) => (
              <details key={i} className="fc-item">
                <summary>{c.domanda}</summary>
                <p>{c.risposta}</p>
              </details>
            ))}
            <button className="btn btn-sm" onClick={() => importaFlashcard(r)}>+ Aggiungi alle mie flashcard</button>
          </div>
        );
      }
      return <QuizPlayer domande={cleanQuiz(r.contenuto)} />;
    } catch {
      return <p className="err">Contenuto non leggibile.</p>;
    }
  }

  if (loading) return <div className="skeleton" style={{ minHeight: 120 }} aria-busy="true" />;

  if (!rows.length) {
    return (
      <section className="card empty">
        <span className="empty-icon" aria-hidden="true">🗺️</span>
        <h3>Nessun materiale di studio</h3>
        <p className="muted">Usa "Studia con l'AI" per creare riassunti, schemi, flashcard e quiz: restano allegati a questo materiale.</p>
      </section>
    );
  }

  return (
    <section className="stack" aria-label="Materiali di studio allegati">
      <h3 className="section-title">Materiali di studio allegati ({rows.length})</h3>
      {rows.map((r) => (
        <article key={r.id} className={`card derivato ${r.nascosto ? "is-hidden" : ""}`}>
          <strong className="derivato-title">{r.titolo}</strong>
          <div className="pills-sm">
            <span className="chip">{ETICHETTA[r.tipo]}</span>
            <span className="chip chip-yellow">Generato dall'AI</span>
            {r.verificato_da && <span className="chip chip-new">✓ Verificato dallo staff</span>}
            {r.nascosto && <span className="chip">Nascosto</span>}
          </div>
          <p className="muted small">Creato da {names[r.owner_id] ?? "—"} · {fmtDate(r.created_at)}</p>
          {corpo(r)}
          <div className="actions">
            {isStaff && (
              <button className="pill" onClick={() => toggleVerify(r)}>{r.verificato_da ? "Togli verifica" : "✓ Verifica"}</button>
            )}
            {isAdmin && (
              <button className="pill" onClick={() => toggleHide(r)}>{r.nascosto ? "👁 Mostra" : "🚫 Nascondi"}</button>
            )}
            {(r.owner_id === uid || isAdmin) && (
              <button className="pill" onClick={() => remove(r.id)}>🗑 Elimina</button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

function SchemaView({ nodi }: { nodi: SchemaNode[] }) {
  return (
    <ul className="schema">
      {nodi.map((n, i) => (
        <li key={i}>
          <span>{n.testo}</span>
          {n.figli.length > 0 && <SchemaView nodi={n.figli} />}
        </li>
      ))}
    </ul>
  );
}

function QuizPlayer({ domande }: { domande: QuizQ[] }) {
  const [ans, setAns] = useState<Record<number, number>>({});
  const answered = Object.keys(ans).length;
  const score = domande.filter((q, i) => ans[i] === q.corretta).length;
  return (
    <div className="stack">
      <ol className="quiz">
        {domande.map((q, i) => {
          const sel = ans[i];
          return (
            <li key={i} className="quiz-q">
              <p className="quiz-text">{q.domanda}</p>
              <div className="quiz-opts">
                {q.opzioni.map((o, j) => {
                  const cls = sel === undefined ? "" : j === q.corretta ? "right" : j === sel ? "wrong" : "";
                  return (
                    <button
                      key={j}
                      type="button"
                      className={`quiz-opt ${cls}`}
                      disabled={sel !== undefined}
                      onClick={() => setAns((a) => ({ ...a, [i]: j }))}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
              {sel !== undefined && q.spiegazione && <p className="muted small">{q.spiegazione}</p>}
            </li>
          );
        })}
      </ol>
      {answered > 0 && (
        <p className="quiz-score">Punteggio: {score} su {domande.length}{answered === domande.length ? " 🎉" : ""}</p>
      )}
    </div>
  );
}
