import { useEffect, useState } from "react";
import { getSupabase } from "../storage/client";

// Popup di valutazione: compare dopo 2 minuti di permanenza, solo se l'app non è già stata valutata.
const TEMPO = 120_000;
const RIPROVA = 30 * 60_000;
const APP = "classics";

export default function Valutazione() {
  const [aperto, setAperto] = useState(false);
  const [stelle, setStelle] = useState(0);
  const [testo, setTesto] = useState("");
  const [msg, setMsg] = useState("");
  const [inviando, setInviando] = useState(false);
  const key = `cav_val_${APP}`;

  useEffect(() => {
    let attivo = 0, ultimo = Date.now(), fine = false, timer: number | undefined;
    const onVis = () => { ultimo = Date.now(); };
    document.addEventListener("visibilitychange", onVis);
    (async () => {
      try {
        const t0 = Number(sessionStorage.getItem(key) || 0);
        if (Date.now() < t0) return;
        const sb = await getSupabase();
        const sess = (await sb.auth.getSession()).data.session;
        if (!sess) return;
        const r = await sb.from("valutazioni_suite").select("stars").eq("user_id", sess.user.id).eq("app", APP).maybeSingle();
        if (r.data) { sessionStorage.setItem(key, String(Date.now() + 1e12)); return; }
        // Tempo attivo: somma solo i secondi in cui la scheda è visibile
        timer = window.setInterval(() => {
          const now = Date.now();
          if (!document.hidden) attivo += now - ultimo;
          ultimo = now;
          if (attivo >= TEMPO && !fine) { fine = true; window.clearInterval(timer); setAperto(true); }
        }, 1000);
      } catch { /* senza valutazione l'app funziona lo stesso */ }
    })();
    return () => { fine = true; if (timer) window.clearInterval(timer); document.removeEventListener("visibilitychange", onVis); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!aperto) return null;

  const invia = async () => {
    setInviando(true); setMsg("Invio…");
    try {
      const sb = await getSupabase();
      const sess = (await sb.auth.getSession()).data.session;
      if (!sess) throw new Error("sessione");
      const r = await sb.from("valutazioni_suite").upsert(
        { user_id: sess.user.id, app: APP, stars: stelle, comment: testo.trim() || null, updated_at: new Date().toISOString() },
        { onConflict: "user_id,app" }
      );
      if (r.error) throw r.error;
      setMsg("Grazie! Il tuo parere è stato inviato.");
      sessionStorage.setItem(key, String(Date.now() + 1e12));
      setTimeout(() => setAperto(false), 1400);
    } catch { setMsg("Non inviata: riprova."); }
    setInviando(false);
  };

  return (
    <div className="cv-val-ov on" role="dialog" aria-modal="true" aria-labelledby="valTitolo" style={{ position: "fixed", inset: 0, zIndex: 250, display: "grid", placeItems: "center", padding: 16, background: "rgba(8,4,30,.7)" }}>
      <div className="cav-card" style={{ width: "min(420px,100%)", textAlign: "center" }}>
        <div style={{ fontSize: "2.4rem" }} aria-hidden="true">⭐</div>
        <h2 id="valTitolo" className="cav-display" style={{ color: "var(--cav-yellow)", fontSize: "1.35rem", margin: "4px 0 6px" }}>Come ti trovi con l'app?</h2>
        <p style={{ color: "var(--cav-muted)", margin: "0 0 14px" }}>Un tuo parere ci aiuta a migliorarla.</p>
        <div role="radiogroup" aria-label="Voto da 1 a 5 stelle" style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 14 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} stelle`} onClick={() => setStelle(n)}
              style={{ background: "none", border: 0, fontSize: "2.1rem", cursor: "pointer", color: n <= stelle ? "var(--cav-yellow)" : "#4b3f8f", transform: n <= stelle ? "scale(1.1)" : "none", transition: "transform .15s, color .15s" }}>★</button>
          ))}
        </div>
        <textarea value={testo} onChange={(e) => setTesto(e.target.value)} maxLength={500} placeholder="Cosa miglioreresti? (facoltativo)" style={{ minHeight: 72 }} />
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 14 }}>
          <button className="cav-btn cav-btn--ghost" type="button" onClick={() => { try { sessionStorage.setItem(key, String(Date.now() + RIPROVA)); } catch { /* */ } setAperto(false); }}>Più tardi</button>
          <button className="cav-btn" type="button" disabled={!stelle || inviando} onClick={invia}>Invia</button>
        </div>
        <p role="status" style={{ minHeight: "1.2em", color: "var(--cav-mint)", fontWeight: 800 }}>{msg}</p>
      </div>
    </div>
  );
}
