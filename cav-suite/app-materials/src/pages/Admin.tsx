import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

// Pannello amministratore di Cav Materials. Ogni operazione è controllata dal database
// (funzioni admin_*): il ruolo non è letto dal browser per decidere cosa mostrare.
type Utente = { id: string; nome: string; cognome: string; email: string; anno: number | null; sezione: string | null; ruolo: string; sospeso: boolean };
type Stat = { materiali: number; nascosti: number; segnalazioni_aperte: number; download_totali: number };
type Segn = { id: string; motivo: string; created_at: string; materiale_id: string; materiali_materiali: { titolo: string; nascosto: boolean } | null };

export default function Admin() {
  const [stato, setStato] = useState<"verifica" | "ok" | "negato">("verifica");
  const [utenti, setUtenti] = useState<Utente[]>([]);
  const [stat, setStat] = useState<Stat | null>(null);
  const [segn, setSegn] = useState<Segn[]>([]);
  const [cerca, setCerca] = useState(""), [anno, setAnno] = useState(""), [sez, setSez] = useState("");
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);

  const carica = async () => {
    const r = await supabase.rpc("admin_utenti", {
      p_cerca: cerca.trim() || null,
      p_anno: anno ? Number(anno) : null,
      p_sezione: sez || null,
    });
    if (r.error) { setStato("negato"); return; }
    setUtenti((r.data as Utente[]) ?? []);
    setStato("ok");
  };

  useEffect(() => {
    (async () => {
      const s = await supabase.rpc("materiali_statistiche");
      if (s.error || !s.data) { setStato("negato"); return; }
      setStat(s.data as Stat);
      const g = await supabase.from("materiali_segnalazioni")
        .select("id,motivo,created_at,materiale_id,materiali_materiali(titolo,nascosto)")
        .eq("stato", "aperta").order("created_at", { ascending: false }).limit(50);
      setSegn((g.data as unknown as Segn[]) ?? []);
      await carica();
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (stato === "ok") void carica(); }, [cerca, anno, sez]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatoUtente = async (u: Utente, ruolo: string, sospeso: boolean) => {
    const r = await supabase.rpc("admin_imposta_stato", { p_user: u.id, p_ruolo: ruolo, p_sospeso: sospeso });
    setMsg(r.error ? { t: "Operazione non riuscita.", ok: false } : { t: "Aggiornato.", ok: true });
    await carica();
  };

  const chiudiSegnalazione = async (s: Segn, nascondi: boolean) => {
    if (nascondi) await supabase.from("materiali_materiali").update({ nascosto: true }).eq("id", s.materiale_id);
    await supabase.from("materiali_segnalazioni").update({ stato: "chiusa" }).eq("id", s.id);
    setSegn((x) => x.filter((y) => y.id !== s.id));
    setMsg({ t: nascondi ? "Materiale nascosto e segnalazione chiusa." : "Segnalazione chiusa.", ok: true });
  };

  if (stato === "verifica") return <div className="cav-skeleton" aria-busy="true" />;
  if (stato === "negato") return (
    <section className="cav-card cav-empty">
      <b>Area riservata</b>
      <p>Questa sezione è solo per gli amministratori.</p>
    </section>
  );

  return (
    <div className="adm">
      <section className="cav-card">
        <h2 className="cav-display">Amministrazione</h2>
        {stat && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {([["Materiali", stat.materiali], ["Nascosti", stat.nascosti], ["Segnalazioni aperte", stat.segnalazioni_aperte], ["Download", stat.download_totali]] as [string, number][]).map(([l, v]) => (
              <span key={l} className="cav-pill cav-pill--muted">{l}: <b>{v}</b></span>
            ))}
          </div>
        )}
      </section>

      {msg && <p role="status" className={`cav-alert ${msg.ok ? "cav-alert--ok" : "cav-alert--err"}`}>{msg.t}</p>}

      <section className="cav-card">
        <h3 className="cav-display">Segnalazioni aperte</h3>
        {segn.length === 0 && <p>Nessuna segnalazione da gestire.</p>}
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
          {segn.map((s) => (
            <li key={s.id} className="cav-surface" style={{ display: "grid", gap: 6 }}>
              <b>{s.materiali_materiali?.titolo ?? "Materiale"}</b>
              <small>{s.motivo}</small>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="cav-btn cav-btn--small cav-btn--pink" onClick={() => chiudiSegnalazione(s, true)}>Nascondi materiale</button>
                <button className="cav-btn cav-btn--small cav-btn--ghost" onClick={() => chiudiSegnalazione(s, false)}>Chiudi segnalazione</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="cav-card">
        <h3 className="cav-display">Utenti</h3>
        <div className="adm-filtri">
          <input placeholder="Nome, cognome o mail" value={cerca} onChange={(e) => setCerca(e.target.value)} aria-label="Cerca utente" />
          <select value={anno} onChange={(e) => setAnno(e.target.value)} aria-label="Classe"><option value="">Classe</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          <select value={sez} onChange={(e) => setSez(e.target.value)} aria-label="Sezione"><option value="">Sezione</option>{"ABCDEFGH".split("").map((l) => <option key={l} value={l}>{l}</option>)}</select>
        </div>
        {utenti.length === 0 && <p>Nessun utente con questi filtri.</p>}
        <div style={{ overflowX: "auto" }}>
          <table className="adm-tab">
            <thead><tr><th style={{ textAlign: "left" }}>Utente</th><th>Classe</th><th>Ruolo</th><th>Stato</th><th /></tr></thead>
            <tbody>
              {utenti.map((u) => (
                <tr key={u.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}>
                  <td style={{ padding: "8px 4px" }}><b>{u.nome} {u.cognome}</b><br /><small>{u.email}</small></td>
                  <td style={{ textAlign: "center" }}>{u.anno ?? "–"}{u.sezione ?? ""}</td>
                  <td style={{ textAlign: "center" }}>{u.ruolo}</td>
                  <td style={{ textAlign: "center" }}>{u.sospeso ? "sospeso" : "attivo"}</td>
                  <td style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "8px 4px" }}>
                    <button className="cav-btn cav-btn--small cav-btn--ghost" onClick={() => setStatoUtente(u, u.ruolo, !u.sospeso)}>{u.sospeso ? "Riattiva" : "Sospendi"}</button>
                    <button className="cav-btn cav-btn--small cav-btn--ghost" onClick={() => setStatoUtente(u, u.ruolo === "admin" ? "studente" : "admin", u.sospeso)}>{u.ruolo === "admin" ? "Rendi studente" : "Rendi admin"}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
