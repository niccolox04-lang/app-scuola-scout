import { useEffect, useState } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";

type Status = "pending" | "approved" | "suspended" | "rejected";
type Tut = { user_id: string; alias: string; subjects: string[]; levels: string[]; bio: string; price_info: string | null; mode: string; status: Status; created_at: string };
type Win = { requests: number; ok: number; cached: number; failed: number; unique: number };
type Db = { last24h: Win; last7d: Win; providers: { name: string; attempts: number; fails: number; avgMs: number | null }[]; topErrors: { err: string; n: number }[]; usersSynced: number | null; ratings: { count: number; avg: number | null } | null };

const TABS: [Status, string, string][] = [["pending", "Da valutare", "#d99a1e"], ["approved", "Approvati", "#2fa56f"], ["suspended", "Sospesi", "#8a8aa3"], ["rejected", "Rifiutati", "#c0475b"]];
const STATUS_LABEL: Record<Status, string> = { pending: "Da valutare", approved: "Approvato", suspended: "Sospeso", rejected: "Rifiutato" };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

async function bearer(): Promise<string> {
  if (!supabaseConfigured) return "";
  try { return (await (await getSupabase()).auth.getSession()).data.session?.access_token ?? ""; } catch { return ""; }
}

// Pannello amministratore (#admin). Entri con il tuo account admin; in alternativa con il token.
export default function AdminPanel() {
  const [mode, setMode] = useState<"checking" | "account" | "token" | "denied">("checking");
  const [tok, setTok] = useState(""), [tutors, setTutors] = useState<Tut[]>([]), [tab, setTab] = useState<"tutor" | "traffico">("tutor");
  const [filter, setFilter] = useState<Status>("pending"), [busy, setBusy] = useState<string | null>(null), [note, setNote] = useState<{ t: string; ok: boolean } | null>(null);
  const [db, setDb] = useState<Db | null>(null), [loading, setLoading] = useState(false);

  const headers = async (t: string): Promise<Record<string, string>> => {
    const h: Record<string, string> = {}, b = await bearer();
    if (t) h["x-admin-token"] = t;
    if (b) h.Authorization = `Bearer ${b}`;
    return h;
  };
  const loadTutors = async (t: string) => {
    setLoading(true);
    try {
      const r = await fetch("/api/admin", { headers: await headers(t) });
      if (!r.ok) return false;
      setTutors(await r.json()); return true;
    } catch { return false; } finally { setLoading(false); }
  };
  const loadStats = async (t: string) => {
    if (!t) return;
    try { const r = await fetch("/api/ai", { headers: { "x-admin-token": t } }); if (r.ok) { const j = await r.json(); setDb(j.db ?? null); } } catch { /* */ }
  };
  // Controllo iniziale: account admin oppure nessun accesso
  useEffect(() => { (async () => {
    if (await loadTutors("")) setMode("account"); else setMode("denied");
  })(); }, []); // eslint-disable-line

  const enterWithToken = async () => {
    if (await loadTutors(tok)) { setMode("token"); void loadStats(tok); setNote({ t: "Accesso con token.", ok: true }); }
    else setNote({ t: "Token non valido.", ok: false });
  };
  const setStatus = async (t: Tut, status: Status) => {
    setBusy(t.user_id); setNote(null);
    try {
      const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json", ...(await headers(tok)) }, body: JSON.stringify({ user_id: t.user_id, status }) });
      if (!r.ok) {
        const e = await r.json().catch(() => ({} as { error?: string }));
        setNote({ t: e.error === "not_found_or_failed" ? "Questo profilo non esiste più: l'elenco è stato aggiornato." : "Operazione non riuscita. Riprova.", ok: false });
        await loadTutors(tok); return;
      }
      await loadTutors(tok);
      setNote({ t: `${t.alias}: ${STATUS_LABEL[status].toLowerCase()}. Il tutor riceve una notifica.`, ok: true });
    } finally { setBusy(null); }
  };
  useEffect(() => { if (!note) return; const i = setTimeout(() => setNote(null), 4500); return () => clearTimeout(i); }, [note]);

  const counts = (s: Status) => tutors.filter((t) => t.status === s).length;
  const shown = tutors.filter((t) => t.status === filter);

  if (mode === "checking") return <main className="adm"><p className="adm-muted">Verifica dell'accesso…</p></main>;

  if (mode === "denied") return <main className="adm adm-login">
    <h1>Area amministratore</h1>
    <p className="adm-muted">Accedi all'app con il tuo account amministratore, poi torna qui. Oppure usa il token.</p>
    <div className="adm-row"><input type="password" value={tok} onChange={(e) => setTok(e.target.value)} onKeyDown={(e) => e.key === "Enter" && enterWithToken()} placeholder="Token amministratore" aria-label="Token amministratore" />
      <button className="adm-btn" onClick={enterWithToken}>Entra</button></div>
    {note && <p role="status" className={note.ok ? "adm-note ok" : "adm-note bad"}>{note.t}</p>}
  </main>;

  return <main className="adm">
    <header className="adm-head"><div><h1>Amministrazione</h1><p className="adm-muted">{mode === "account" ? "Accesso con il tuo account" : "Accesso con token"}</p></div>
      <button className="adm-ghost" onClick={() => loadTutors(tok)} disabled={loading}>{loading ? "…" : "Aggiorna"}</button></header>

    <nav className="adm-tabs" role="tablist">
      <button role="tab" aria-selected={tab === "tutor"} onClick={() => setTab("tutor")}>Tutor</button>
      <button role="tab" aria-selected={tab === "traffico"} onClick={() => { setTab("traffico"); if (!db && tok) void loadStats(tok); }}>Traffico AI</button>
    </nav>

    {note && <p role="status" className={note.ok ? "adm-note ok" : "adm-note bad"}>{note.t}</p>}

    {tab === "tutor" && <section className="adm-section">
      <div className="adm-filters" role="tablist" aria-label="Stato dei tutor">
        {TABS.map(([k, l, c]) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} style={{ "--c": c } as React.CSSProperties}><i />{l}<b>{counts(k)}</b></button>)}
      </div>
      {shown.length === 0 && <div className="adm-empty">{filter === "pending" ? "Nessuna candidatura da valutare." : `Nessun tutor ${STATUS_LABEL[filter].toLowerCase()}.`}</div>}
      <div className="adm-grid">{shown.map((t) => <article key={t.user_id} className="adm-card" data-s={t.status}>
        <header><b>{t.alias}</b><span className="adm-pill" data-s={t.status}>{STATUS_LABEL[t.status]}</span></header>
        <div className="adm-chips">{t.subjects.map((x) => <span key={x}>{x}</span>)}{t.levels.map((x) => <span key={x} className="lvl">{x}</span>)}<span className="lvl">{t.mode}</span>{t.price_info && <span className="lvl">{t.price_info}</span>}</div>
        <p>{t.bio}</p>
        <footer>
          {t.status !== "approved" && <button className="adm-approve" disabled={busy === t.user_id} onClick={() => setStatus(t, "approved")}>✓ Approva</button>}
          {t.status === "pending" && <button className="adm-no" disabled={busy === t.user_id} onClick={() => setStatus(t, "rejected")}>Rifiuta</button>}
          {t.status === "approved" && <button className="adm-no" disabled={busy === t.user_id} onClick={() => setStatus(t, "suspended")}>Sospendi</button>}
          {(t.status === "suspended" || t.status === "rejected") && <button className="adm-ghost" disabled={busy === t.user_id} onClick={() => setStatus(t, "approved")}>Riattiva</button>}
        </footer>
      </article>)}</div>
    </section>}

    {tab === "traffico" && <section className="adm-section">
      {mode === "account" && !tok && <div className="adm-row"><input type="password" value={tok} onChange={(e) => setTok(e.target.value)} placeholder="Token per vedere il traffico" aria-label="Token per il traffico" /><button className="adm-btn" onClick={() => loadStats(tok)}>Mostra</button></div>}
      {!db && <p className="adm-muted">Le statistiche di traffico richiedono il token amministratore.</p>}
      {db && <>
        <div className="adm-stats">{([["Richieste 24h", db.last24h.requests], ["Riuscite", pct(db.last24h.ok, db.last24h.requests)], ["Da cache", db.last24h.cached], ["Visitatori 24h", db.last24h.unique], ["Richieste 7g", db.last7d.requests], ["Falliti 24h", db.last24h.failed], ["Utenti sincronizzati", db.usersSynced ?? "–"], ["Valutazione", db.ratings ? `${db.ratings.avg ?? "–"} ★ (${db.ratings.count})` : "–"]] as const).map(([l, v]) => <div key={l}><span>{l}</span><b>{v}</b></div>)}</div>
        {db.providers.length > 0 && <table className="adm-table"><thead><tr><th>Provider</th><th>Tentativi</th><th>Errori</th><th>Latenza</th></tr></thead><tbody>{db.providers.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.attempts}</td><td>{p.fails} ({pct(p.fails, p.attempts)})</td><td>{p.avgMs ?? "–"} ms</td></tr>)}</tbody></table>}
      </>}
    </section>}

    <p className="adm-foot">Non vengono mostrati testi di chat, chiavi o indirizzi IP. Un tutor approvato riceve una notifica nel proprio account.</p>
  </main>;
}
