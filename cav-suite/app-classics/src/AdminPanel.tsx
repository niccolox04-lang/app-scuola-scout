import { useEffect, useState } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";

// Pannello amministratore (#admin). Solo per account con ruolo "admin" nel progetto unico.
// Nessun token: l'accesso è verificato dal database (funzioni admin_*), non dall'interfaccia.
type Status = "pending" | "approved" | "suspended" | "rejected";
type Tut = { user_id: string; alias: string; status: Status; subjects: string[]; levels: string[]; bio: string; price_info: string | null; created_at: string };
type Stats = { tutor_in_attesa: number; tutor_approvati: number; chat_aperte: number; segnalazioni_chat: number; segnalazioni_gruppi: number; gruppi_attivi: number; valutazione_media: number | null };
type Segn = { tipo: string; id: number; reason: string; created_at: string };

const TABS: [Status, string, string][] = [["pending", "Da valutare", "#d99a1e"], ["approved", "Approvati", "#2fa56f"], ["suspended", "Sospesi", "#8a8aa3"], ["rejected", "Rifiutati", "#c0475b"]];
const STATUS_LABEL: Record<Status, string> = { pending: "Da valutare", approved: "Approvato", suspended: "Sospeso", rejected: "Rifiutato" };

export default function AdminPanel() {
  const [mode, setMode] = useState<"checking" | "ok" | "denied" | "off">("checking");
  const [tutors, setTutors] = useState<Tut[]>([]), [segn, setSegn] = useState<Segn[]>([]), [stats, setStats] = useState<Stats | null>(null);
  const [tab, setTab] = useState<"tutor" | "segnalazioni" | "statistiche">("tutor");
  const [filter, setFilter] = useState<Status>("pending"), [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ t: string; ok: boolean } | null>(null), [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const sb = await getSupabase();
      const [t, g, st] = await Promise.all([sb.rpc("admin_tutor_lista"), sb.rpc("admin_segnalazioni"), sb.rpc("admin_statistiche")]);
      if (t.error || st.error) { setMode("denied"); return; }
      setTutors((t.data as Tut[]) ?? []);
      setSegn((g.data as Segn[]) ?? []);
      setStats((st.data as Stats) ?? null);
      setMode("ok");
    } catch { setMode("off"); } finally { setLoading(false); }
  };

  useEffect(() => {
    if (!supabaseConfigured) { setMode("off"); return; }
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = async (t: Tut, status: Status) => {
    setBusy(t.user_id); setNote(null);
    try {
      const sb = await getSupabase();
      const { error } = await sb.rpc("admin_tutor_stato", { p_user: t.user_id, p_status: status });
      if (error) { setNote({ t: "Operazione non riuscita. Riprova.", ok: false }); return; }
      await load();
      setNote({ t: `${t.alias}: ${STATUS_LABEL[status].toLowerCase()}. Il tutor riceve una notifica.`, ok: true });
    } finally { setBusy(null); }
  };

  useEffect(() => { if (!note) return; const i = setTimeout(() => setNote(null), 4500); return () => clearTimeout(i); }, [note]);

  if (mode === "checking") return <main className="adm"><p className="adm-muted">Verifica dell'accesso…</p></main>;
  if (mode === "off") return <main className="adm adm-login"><h1>Area amministratore</h1><p className="adm-muted">Il servizio non è disponibile in questo momento.</p></main>;
  if (mode === "denied") return <main className="adm adm-login"><h1>Area riservata</h1><p className="adm-muted">Questa area è solo per gli amministratori. Accedi dal sito principale CAV con un account amministratore.</p><a className="adm-btn" href="https://cav-hub.netlify.app">Vai al sito CAV</a></main>;

  const counts = (s: Status) => tutors.filter((t) => t.status === s).length;
  const shown = tutors.filter((t) => t.status === filter);

  return <main className="adm">
    <header className="adm-head"><div><h1>Amministrazione</h1><p className="adm-muted">Accesso verificato dal database</p></div>
      <button className="adm-ghost" onClick={load} disabled={loading}>{loading ? "…" : "Aggiorna"}</button></header>

    <nav className="adm-tabs" role="tablist">
      <button role="tab" aria-selected={tab === "tutor"} onClick={() => setTab("tutor")}>Tutor</button>
      <button role="tab" aria-selected={tab === "segnalazioni"} onClick={() => setTab("segnalazioni")}>Segnalazioni {segn.length > 0 && <b>{segn.length}</b>}</button>
      <button role="tab" aria-selected={tab === "statistiche"} onClick={() => setTab("statistiche")}>Statistiche</button>
    </nav>

    {note && <p role="status" className={note.ok ? "adm-note ok" : "adm-note bad"}>{note.t}</p>}

    {tab === "tutor" && <section className="adm-section">
      <div className="adm-filters" role="tablist" aria-label="Stato dei tutor">
        {TABS.map(([k, l, c]) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} style={{ "--c": c } as React.CSSProperties}><i />{l}<b>{counts(k)}</b></button>)}
      </div>
      {shown.length === 0 && <div className="adm-empty">{filter === "pending" ? "Nessuna candidatura da valutare." : `Nessun tutor ${STATUS_LABEL[filter].toLowerCase()}.`}</div>}
      <div className="adm-grid">{shown.map((t) => <article key={t.user_id} className="adm-card" data-s={t.status}>
        <header><b>{t.alias}</b><span className="adm-pill" data-s={t.status}>{STATUS_LABEL[t.status]}</span></header>
        <div className="adm-chips">{t.subjects.map((x) => <span key={x}>{x}</span>)}{t.levels.map((x) => <span key={x} className="lvl">{x}</span>)}{t.price_info && <span className="lvl">{t.price_info}</span>}</div>
        <p>{t.bio}</p>
        <footer>
          {t.status !== "approved" && <button className="adm-approve" disabled={busy === t.user_id} onClick={() => setStatus(t, "approved")}>✓ Approva</button>}
          {t.status === "pending" && <button className="adm-no" disabled={busy === t.user_id} onClick={() => setStatus(t, "rejected")}>Rifiuta</button>}
          {t.status === "approved" && <button className="adm-no" disabled={busy === t.user_id} onClick={() => setStatus(t, "suspended")}>Sospendi</button>}
          {(t.status === "suspended" || t.status === "rejected") && <button className="adm-ghost" disabled={busy === t.user_id} onClick={() => setStatus(t, "approved")}>Riattiva</button>}
        </footer>
      </article>)}</div>
    </section>}

    {tab === "segnalazioni" && <section className="adm-section">
      {segn.length === 0 && <div className="adm-empty">Nessuna segnalazione aperta.</div>}
      <ul className="adm-list">{segn.map((s) => <li key={`${s.tipo}-${s.id}`}><b>{s.tipo === "chat" ? "Chat tutor" : "Gruppo di studio"}</b> · {new Date(s.created_at).toLocaleString("it-IT")}<p>{s.reason}</p></li>)}</ul>
    </section>}

    {tab === "statistiche" && <section className="adm-section">
      {!stats && <p className="adm-muted">Statistiche non disponibili.</p>}
      {stats && <div className="adm-stats">
        {([["Tutor in attesa", stats.tutor_in_attesa], ["Tutor approvati", stats.tutor_approvati], ["Chat aperte", stats.chat_aperte], ["Segnalazioni chat", stats.segnalazioni_chat], ["Segnalazioni gruppi", stats.segnalazioni_gruppi], ["Gruppi attivi", stats.gruppi_attivi], ["Valutazione media", stats.valutazione_media ?? "–"]] as [string, number | string][]).map(([l, v]) => (
          <div key={l} className="adm-stat"><b>{v}</b><span>{l}</span></div>
        ))}
      </div>}
    </section>}

    <p className="adm-foot">Nessun testo di chat o dato personale è mostrato in questa area, salvo le segnalazioni necessarie alla moderazione.</p>
  </main>;
}
