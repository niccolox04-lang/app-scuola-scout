import { useState } from "react";
import { supabase } from "../lib/supabase";
import { callAI } from "../lib/api";
import { toast } from "../lib/toast";
import { cleanCards, cleanQuiz, cleanRiassunto, cleanSchema, extractJson, type Tipo } from "../lib/derivati";

const SPEC: Record<Tipo, { label: string; icon: string; system: string; user: (t: string) => string }> = {
  riassunto: {
    label: "Riassunto",
    icon: "📝",
    system: "Rispondi in italiano con testo semplice, senza markdown, al massimo 10 righe.",
    user: (t) => `Riassumi questo testo per lo studio:\n\n${t}`,
  },
  schema: {
    label: "Schema",
    icon: "🗺️",
    system: 'Rispondi SOLO con un oggetto JSON valido, senza testo fuori e senza markdown, con questa forma: {"titolo": "...", "nodi": [{"testo": "...", "figli": []}]}. Massimo 3 livelli e 25 nodi in totale, in italiano.',
    user: (t) => `Crea uno schema ad albero per studiare questo testo:\n\n${t}`,
  },
  flashcard: {
    label: "Flashcard",
    icon: "🧠",
    system: 'Rispondi SOLO con un array JSON valido, senza testo fuori e senza markdown: [{"domanda": "...", "risposta": "..."}]. Otto elementi, in italiano, basati solo sul testo.',
    user: (t) => `Crea flashcard di ripasso da questo testo:\n\n${t}`,
  },
  quiz: {
    label: "Quiz",
    icon: "❓",
    system: 'Rispondi SOLO con un array JSON valido, senza testo fuori e senza markdown: [{"domanda": "...", "opzioni": ["...", "...", "...", "..."], "corretta": 0, "spiegazione": "..."}]. Cinque domande in italiano, una sola risposta corretta, "corretta" è l\'indice (0-3) dell\'opzione giusta, basate solo sul testo.',
    user: (t) => `Crea un quiz di verifica da questo testo:\n\n${t}`,
  },
};

export function AiStudio({ materialId, materialTitle, uid, text, onCreated }: {
  materialId: string; materialTitle: string; uid: string; text: string; onCreated: () => void;
}) {
  const [busy, setBusy] = useState<Tipo | null>(null);

  async function genera(tipo: Tipo) {
    if (!text) return toast("Questo materiale non ha testo leggibile", "err");
    setBusy(tipo);
    try {
      const spec = SPEC[tipo];
      const raw = await callAI(
        [
          { role: "system", content: spec.system },
          { role: "user", content: spec.user(text.slice(0, 10000)) },
        ],
        { tier: "deep", maxTokens: 1800 }
      );
      let contenuto: unknown;
      if (tipo === "riassunto") contenuto = cleanRiassunto(raw);
      else {
        const json = extractJson(raw);
        contenuto = tipo === "schema" ? cleanSchema(json) : tipo === "flashcard" ? cleanCards(json) : cleanQuiz(json);
      }
      const { error } = await supabase.from("materiali_derivati").insert({
        materiale_id: materialId,
        owner_id: uid,
        tipo,
        titolo: `${spec.label} – ${materialTitle}`.slice(0, 150),
        contenuto,
      });
      if (error) throw error;
      toast(`${spec.label} creato e allegato al materiale`, "ok");
      onCreated();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card ai-studio" aria-labelledby="ai-title">
      <h3 id="ai-title">Studia con l'AI</h3>
      <p className="muted small">
        Il risultato viene allegato subito a questo materiale e lo vedono gli altri utenti che possono accedervi.
        L'AI può sbagliare: controlla sempre prima di studiare.
      </p>
      <div className="ai-buttons">
        {(Object.keys(SPEC) as Tipo[]).map((t) => (
          <button key={t} className="btn btn-sm" disabled={busy !== null || !text} onClick={() => genera(t)}>
            {busy === t ? "Creo…" : `${SPEC[t].icon} ${SPEC[t].label}`}
          </button>
        ))}
      </div>
    </section>
  );
}
