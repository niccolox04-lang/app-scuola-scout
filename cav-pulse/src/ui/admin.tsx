import { useState } from "react";
import { CATEGORY_LABEL, COLLAB_LABEL, FLAG_LABEL, PROPOSAL_STATUS_LABEL, ROLE_LABEL, SEDE_LABEL, TOPICS } from "../domain/labels";
import { can } from "../domain/permissions";
import { ROLES, type Role } from "../domain/types";
import type { ReportDecision } from "../services/moderation";
import { Async, Confirm, Empty, Link, Pill, useAction, useApp, useData } from "./kit";
import { fmt, ProposalStatusPill, Where } from "./parts";
import { checkSupabaseConfig, READINESS } from "../api/supabaseConfig";
import { CONTRACT_METHODS } from "../api/contract";
import { coverageOf, type Coverage } from "../api/supabaseApi";

const COVERAGE_ROWS: [Coverage, string, "mint" | "yellow" | "pink" | "violet"][] = [
  ["auth", "accesso", "yellow"], ["rpc", "scrittura SQL", "yellow"], ["lettura", "lettura SQL", "yellow"], ["calcolata", "calcolata sui dati letti", "yellow"],
  ["non_offerta", "non offerta dal servizio", "pink"], ["solo_locale", "solo locale", "violet"],
];

type Tab = "moderazione" | "raggruppa" | "proposte" | "abusi" | "utenti" | "registro" | "integrazione";

export function AdminPage() {
  const { me } = useApp();
  const tabs: [Tab, string, boolean][] = [
    ["moderazione", "Moderazione", can(me.role, "moderation.review")], ["raggruppa", "Raggruppamento", can(me.role, "reports.group")],
    ["proposte", "Proposte e stati", true], ["abusi", "Abusi", can(me.role, "flags.resolve")],
    ["utenti", "Utenti e ruoli", can(me.role, "users.manage")], ["registro", "Registro operazioni", can(me.role, "audit.read")], ["integrazione", "Integrazione (inattiva)", can(me.role, "users.manage")],
  ];
  const first = tabs.find((t) => t[2])![0];
  const [tab, setTab] = useState<Tab>(first);
  return (
    <>
      <div className="page-head"><div><h1>Gestione</h1><p>Area dimostrativa per {ROLE_LABEL[me.role].toLowerCase()}. Ogni operazione è verificata nel servizio e registrata. Nessun potere viene attribuito automaticamente alla scuola.</p></div></div>
      <div className="tabs" role="tablist" aria-label="Sezioni di gestione" onKeyDown={(e) => {
        const vis = tabs.filter((t) => t[2]).map((t) => t[0]); const i = vis.indexOf(tab);
        const n = e.key === "ArrowRight" ? vis[(i + 1) % vis.length] : e.key === "ArrowLeft" ? vis[(i - 1 + vis.length) % vis.length] : e.key === "Home" ? vis[0] : e.key === "End" ? vis[vis.length - 1] : null;
        if (n) { e.preventDefault(); setTab(n); requestAnimationFrame(() => document.getElementById(`tab-${n}`)?.focus()); }
      }}>{tabs.filter((t) => t[2]).map(([k, l]) => <button key={k} id={`tab-${k}`} role="tab" aria-selected={tab === k} aria-controls="tabpanel" tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === "moderazione" && <Moderation />}{tab === "raggruppa" && <Grouping />}{tab === "proposte" && <ProposalsAdmin />}
      {tab === "abusi" && <Abuse />}{tab === "utenti" && <Users />}{tab === "registro" && <AuditLog />}{tab === "integrazione" && <Integration />}
      </div>
    </>
  );
}

function Moderation() {
  const { api } = useApp();
  const q = useData(() => api.queue(), []);
  const { run } = useAction();
  const [act, setAct] = useState<{ kind: "report" | "proposal"; id: string; d: string } | null>(null);
  const [img, setImg] = useState(false);
  return (
    <Async s={q}>{(d) => (
      <>
        <h2>Segnalazioni da controllare ({d.reports.length})</h2>
        {d.reports.length ? <div className="stack">{d.reports.map((r) => (
          <div className="panel" key={r.id}>
            <div className="meta">{r.visibility === "riservata" ? <Pill tone="violet">🔒 Riservata · autore non visibile</Pill> : <Pill>Pubblica</Pill>}<Where {...r} /><small>{fmt(r.date)}</small></div>
            <h3 style={{ marginTop: 6 }}>{r.title}</h3><p style={{ color: "#fff" }}>{r.description}</p>
            {r.image && <img className="proof" src={r.image} alt="Immagine allegata" />}
            {r.flags.length > 0 && <div className="alert info"><b>Avvisi automatici</b> (euristici, non un giudizio): {r.flags.join(", ")}.</div>}
            <div className="row">
              <button className="btn small mint" onClick={() => { setImg(false); setAct({ kind: "report", id: r.id, d: "approva" }); }}>{r.visibility === "riservata" ? "Prendi in carico" : "Approva e pubblica"}</button>
              <button className="btn small ghost" onClick={() => setAct({ kind: "report", id: r.id, d: "respingi" })}>Non pubblicare</button>
              <button className="btn small ghost" onClick={() => setAct({ kind: "report", id: r.id, d: "nascondi" })}>Nascondi</button>
              <Link to={`/segnalazioni/${r.id}`}>Apri</Link>
            </div></div>
        ))}</div> : <Empty title="Coda vuota">Nessuna segnalazione in attesa.</Empty>}
        <h2 style={{ marginTop: 26 }}>Proposte da controllare ({d.proposals.length})</h2>
        {d.proposals.length ? <div className="stack">{d.proposals.map((p) => (
          <div className="panel" key={p.id}><h3>{p.title}</h3><p style={{ color: "#fff" }}>{p.problem}</p><p>{p.solution}</p>
            <div className="row"><button className="btn small mint" onClick={() => setAct({ kind: "proposal", id: p.id, d: "approva" })}>Approva</button><button className="btn small ghost" onClick={() => setAct({ kind: "proposal", id: p.id, d: "respingi" })}>Rimanda all'autore</button><button className="btn small ghost" onClick={() => setAct({ kind: "proposal", id: p.id, d: "nascondi" })}>Nascondi</button></div></div>
        ))}</div> : <Empty title="Coda vuota">Nessuna proposta in attesa.</Empty>}
        {d.reservedOpen.length > 0 && <><h2 style={{ marginTop: 26 }}>Riservate in carico ({d.reservedOpen.length})</h2><div className="stack">{d.reservedOpen.map((r) => (
          <div className="panel" key={r.id}><Pill tone="violet">🔒 Mai pubblica</Pill><h3 style={{ marginTop: 6 }}>{r.title}</h3><p>{r.description}</p><button className="btn small mint" onClick={() => setAct({ kind: "report", id: r.id, d: "risolta" })}>Segna come gestita</button></div>
        ))}</div></>}
        {act && <Confirm title={`Conferma: ${act.d}`} minReason={10} label="Registra" onClose={() => setAct(null)} onConfirm={async (reason) => {
          const ok = await run(async () => { if (act.kind === "report") await api.moderateReport(act.id, act.d as ReportDecision, reason, img); else await api.moderateProposal(act.id, act.d as "approva", reason); return true; }, "Operazione registrata.");
          if (ok) setAct(null);
        }}>
          {act.kind === "report" && act.d === "approva" && d.reports.find((r) => r.id === act.id)?.image && <label className="check"><input type="checkbox" checked={img} onChange={(e) => setImg(e.target.checked)} />Approva anche l'immagine (controllata: nessun volto, dati o testo personale)</label>}
          <p className="hint">La motivazione sarà mostrata all'autore in caso di rifiuto e finirà nel registro.</p>
        </Confirm>}
      </>
    )}</Async>
  );
}

function Grouping() {
  const { api } = useApp();
  const sug = useData(() => api.groupSuggestions(), []);
  const groups = useData(() => api.listGroups(), []);
  const { run, errors } = useAction();
  const [draft, setDraft] = useState<{ ids: string[]; title: string; summary: string; category: string; sede: string; topic: string } | null>(null);
  const [unlink, setUnlink] = useState<string | null>(null);
  return (
    <>
      <div className="alert info">I suggerimenti sono calcolati con regole di somiglianza del testo. <b>Nulla viene unito in automatico</b>: decidi tu, verificando che si tratti della stessa situazione. Le segnalazioni originali restano sempre.</div>
      <h2>Raggruppamenti suggeriti</h2>
      <Async s={sug}>{(l) => l.length ? <div className="stack">{l.map((s, i) => (
        <div className="panel" key={i}>
          <div className="meta"><Pill tone="mint">somiglianza ≥ {s.score}%</Pill>{s.shared.length > 0 && <Pill>parole comuni: {s.shared.join(", ")}</Pill>}{s.warnings.map((w) => <Pill key={w} tone="yellow">{w}</Pill>)}</div>
          <ul>{s.reports.map((r) => <li key={r.id}><Link to={`/segnalazioni/${r.id}`}>{r.title}</Link> <small>({SEDE_LABEL[r.sede]}{r.visibility === "riservata" ? " · riservata" : ""})</small></li>)}</ul>
          <button className="btn small" onClick={() => setDraft({ ids: s.reports.map((r) => r.id), title: "", summary: "", category: s.reports[0].category, sede: s.reports[0].sede, topic: s.reports[0].topic })}>Verifica e crea il problema</button>
        </div>
      ))}</div> : <Empty title="Nessun suggerimento">Non ci sono segnalazioni non collegate abbastanza simili.</Empty>}</Async>
      <h2 style={{ marginTop: 26 }}>Problemi aggregati</h2>
      <Async s={groups}>{(l) => <div className="stack">{l.map((g) => (
        <div className="panel" key={g.id}><div className="row between"><div><b>{g.title}</b><br /><small>{g.totalLinked} segnalazioni collegate (conteggio riservato alla moderazione)</small></div><Link to={`/problemi/${g.id}`}>Apri</Link></div>
          <div className="row" style={{ marginTop: 8 }}>{g.reports.map((r) => <button key={r.id} className="btn small ghost" onClick={() => setUnlink(r.id)}>Scollega: {r.title.slice(0, 28)}…</button>)}</div></div>
      ))}</div>}</Async>
      {draft && (
        <Confirm title="Nuovo problema aggregato" label="Crea" onClose={() => setDraft(null)} onConfirm={async () => { const r = await run(() => api.createGroup(draft, draft.ids), "Problema creato."); if (r) setDraft(null); }}>
          <p>Hai verificato che le {draft.ids.length} segnalazioni riguardano la stessa situazione? Scrivi titolo e sintesi senza dati personali.</p>
          <div className="field"><label htmlFor="g-t">Titolo</label><input id="g-t" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />{errors.title && <div className="error">{errors.title}</div>}</div>
          <div className="field"><label htmlFor="g-s">Sintesi neutra</label><textarea id="g-s" rows={3} value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />{errors.summary && <div className="error">{errors.summary}</div>}</div>
          <p className="hint">{CATEGORY_LABEL[draft.category as keyof typeof CATEGORY_LABEL]} · {draft.topic} · {SEDE_LABEL[draft.sede as keyof typeof SEDE_LABEL]} · argomenti possibili: {TOPICS[draft.category as keyof typeof TOPICS].length}</p>
        </Confirm>
      )}
      {unlink && <Confirm title="Scollega la segnalazione" minReason={10} onClose={() => setUnlink(null)} onConfirm={async (reason) => { if (await run(() => api.removeFromGroup(unlink, reason), "Segnalazione scollegata (l'originale resta).")) setUnlink(null); }}><p>La segnalazione non viene eliminata: torna semplicemente isolata.</p></Confirm>}
    </>
  );
}

function ProposalsAdmin() {
  const { api, me } = useApp();
  const s = useData(() => api.staffProposals(), []);
  const refs = useData(() => (can(me.role, "proposal.assign") ? api.referents() : Promise.resolve([])), []);
  const { run } = useAction();
  const [open, setOpen] = useState<string | null>(null);
  const collab = useData(() => (open ? api.listCollaborations(open) : Promise.resolve([])), [open]);
  const [init, setInit] = useState<{ id: string; title: string; description: string } | null>(null);
  return (
    <Async s={s}>{(l) => <>{l.length ? <div className="stack">{l.map((p) => (
      <div className="panel" key={p.id}>
        <div className="row between"><div><ProposalStatusPill s={p.status} /> <b>{p.title}</b><br /><small>{p.supportCount} sostegni · {fmt(p.updatedDate)} · {p.hasReferent ? "referente assegnato" : "nessun referente"}</small></div><Link to={`/proposte/${p.id}`} className="btn small ghost">Apri e cambia stato</Link></div>
        <div className="row" style={{ marginTop: 8 }}>
          {can(me.role, "proposal.assign") && p.moderation === "approvata" && <select aria-label="Assegna referente" style={{ width: "auto" }} value={p.referentId ?? ""} onChange={(e) => e.target.value && run(() => api.assignReferent(p.id, e.target.value), "Referente assegnato.")}><option value="">Assegna referente…</option>{refs.data?.map((r) => <option key={r.id} value={r.id}>{r.alias}</option>)}</select>}
          {p.canManageCollaborations && p.wantsCollaborators && <button className="btn small ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>Collaborazioni</button>}
          {can(me.role, "initiative.manage") && !p.initiativeId && ["approvata", "in_realizzazione"].includes(p.status) && <button className="btn small mint" onClick={() => setInit({ id: p.id, title: "", description: "" })}>Avvia iniziativa</button>}
          {p.initiativeId && <Link to={`/iniziative/${p.initiativeId}`}>Iniziativa</Link>}
        </div>
        {open === p.id && <Async s={collab}>{(m) => m.length ? <table className="t"><tbody>{m.map((x) => <tr key={x.id}><td>{x.alias}</td><td>{x.area}</td><td>{x.availability}</td><td><Pill>{COLLAB_LABEL[x.status]}</Pill></td><td>{x.status === "in_attesa" && <span className="row"><button className="btn small mint" onClick={() => run(() => api.reviewCollaboration(x.id, true), "Accettata.")}>Accetta</button><button className="btn small ghost" onClick={() => run(() => api.reviewCollaboration(x.id, false), "Non accolta.")}>No</button></span>}</td></tr>)}</tbody></table> : <p>Nessuna richiesta.</p>}</Async>}
      </div>
    ))}</div> : <Empty title="Nessuna proposta">Non ci sono proposte nel tuo ambito.</Empty>}
    {init && <Confirm title="Avvia iniziativa" label="Avvia" onClose={() => setInit(null)} onConfirm={async () => { if (await run(() => api.createInitiative(init.id, init), "Iniziativa avviata.")) setInit(null); }}>
      <div className="field"><label htmlFor="i-t">Titolo</label><input id="i-t" value={init.title} onChange={(e) => setInit({ ...init, title: e.target.value })} /></div>
      <div className="field"><label htmlFor="i-d">Descrizione</label><textarea id="i-d" rows={3} value={init.description} onChange={(e) => setInit({ ...init, description: e.target.value })} /></div></Confirm>}</>}
    </Async>
  );
}

function Abuse() {
  const { api } = useApp();
  const s = useData(() => api.listFlags(), []);
  const { run } = useAction();
  const [act, setAct] = useState<{ id: string; accept: boolean; type: "report" | "proposal"; target: string } | null>(null);
  const [hide, setHide] = useState(true); const [suspend, setSuspend] = useState(false);
  return (
    <>
      <Async s={s}>{(l) => l.length ? <div className="t-wrap"><table className="t"><thead><tr><th>Contenuto</th><th>Motivo</th><th>Stato</th><th /></tr></thead><tbody>{l.map((f) => (
        <tr key={f.id}><td><Link to={f.targetType === "report" ? `/segnalazioni/${f.targetId}` : `/proposte/${f.targetId}`}>{f.targetTitle}</Link><br /><small>{f.date}</small></td><td>{FLAG_LABEL[f.reason]}</td><td><Pill tone={f.status === "aperta" ? "yellow" : "mint"}>{f.status}</Pill></td>
          <td>{f.status === "aperta" && <span className="row"><button className="btn small" onClick={() => setAct({ id: f.id, accept: true, type: f.targetType, target: f.targetId })}>Accogli</button><button className="btn small ghost" onClick={() => setAct({ id: f.id, accept: false, type: f.targetType, target: f.targetId })}>Respingi</button></span>}</td></tr>
      ))}</tbody></table></div> : <Empty title="Nessuna segnalazione di abuso">Tutto tranquillo.</Empty>}</Async>
      {act && <Confirm title={act.accept ? "Accogli la segnalazione" : "Respingi la segnalazione"} minReason={10} onClose={() => setAct(null)} onConfirm={async (reason) => {
        const ok = await run(async () => { await api.resolveFlag(act.id, act.accept, reason, act.accept && hide); if (act.accept && suspend) await api.suspendAuthor(act.type, act.target, 7, reason); }, "Registrato.");
        if (ok !== undefined) setAct(null);
      }}>
        {act.accept && <><label className="check"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />Nascondi il contenuto</label><label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={suspend} onChange={(e) => setSuspend(e.target.checked)} />Sospendi chi l'ha scritto per 7 giorni (la sua identità resta nascosta)</label></>}
      </Confirm>}
    </>
  );
}

function Users() {
  const { api, me } = useApp();
  const s = useData(() => api.users(), []);
  const { run } = useAction();
  const [act, setAct] = useState<{ id: string; kind: "role" | "active"; role?: Role; active?: boolean } | null>(null);
  return (
    <>
      <div className="alert info">Gli utenti sono identificati da uno pseudonimo. Non puoi cambiare il tuo ruolo né disattivarti. In produzione i ruoli di gestione richiederanno verifica in due passaggi.</div>
      <Async s={s}>{(l) => <div className="t-wrap"><table className="t"><thead><tr><th>Profilo</th><th>Ruolo</th><th>Stato</th></tr></thead><tbody>{l.filter((u) => !u.id.startsWith("demo-extra")).map((u) => (
        <tr key={u.id}><td>{u.alias}</td>
          <td><select aria-label={`Ruolo di ${u.alias}`} style={{ width: "auto" }} disabled={u.id === me.id} value={u.role} onChange={(e) => setAct({ id: u.id, kind: "role", role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></td>
          <td><button className="btn small ghost" disabled={u.id === me.id} onClick={() => setAct({ id: u.id, kind: "active", active: !u.active })}>{u.active ? "Attivo · disattiva" : "Disattivato · riattiva"}</button></td></tr>
      ))}</tbody></table><small>Altri {l.filter((u) => u.id.startsWith("demo-extra")).length} account di prova studente non sono elencati.</small></div>}</Async>
      {act && <Confirm title={act.kind === "role" ? "Cambia ruolo" : "Cambia stato dell'account"} minReason={10} onClose={() => setAct(null)} onConfirm={async (reason) => { if (await run(() => act.kind === "role" ? api.setRole(act.id, act.role!, reason) : api.setActive(act.id, act.active!, reason), "Registrato.")) setAct(null); }}><p>L'operazione è registrata nel registro con la motivazione.</p></Confirm>}
    </>
  );
}

function AuditLog() {
  const { api } = useApp();
  const s = useData(() => api.auditLog(), []);
  return (
    <Async s={s}>{(l) => l.length ? <div className="t-wrap"><table className="t"><thead><tr><th>Quando</th><th>Chi</th><th>Operazione</th><th>Dettaglio</th></tr></thead><tbody>{l.map((a) => <tr key={a.id}><td>{new Date(a.at).toLocaleString("it-IT")}</td><td>{a.actorAlias}<br /><small>{a.actorRole}</small></td><td>{a.action}<br /><small>{a.targetType} {a.targetId.slice(0, 14)}</small></td><td>{a.detail}</td></tr>)}</tbody></table></div> : <Empty title="Registro vuoto">Le operazioni di gestione compariranno qui, in sola lettura.</Empty>}</Async>
  );
}
export { PROPOSAL_STATUS_LABEL };

function Integration() {
  const cov = coverageOf(CONTRACT_METHODS);
  const [url, setUrl] = useState(""); const [key, setKey] = useState("");
  const [res, setRes] = useState<ReturnType<typeof checkSupabaseConfig> | null>(null);
  return (
    <div className="stack">
      <div className="alert info"><b>Supabase NON è collegato.</b> Questa schermata controlla solo il formato dei valori, sul tuo dispositivo: non si connette, non salva e non invia nulla. Il collegamento sarà attivato solo dopo l'autorizzazione esplicita.</div>
      <form className="card" onSubmit={(e) => { e.preventDefault(); setRes(checkSupabaseConfig(url, key)); }} autoComplete="off">
        <h2>Verifica del formato</h2>
        <div className="field"><label htmlFor="sb-url">Indirizzo del progetto</label><input id="sb-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxxxxxx.supabase.co" spellCheck={false} /></div>
        <div className="field"><label htmlFor="sb-key">Chiave pubblica (mai la service role)</label><input id="sb-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_…" spellCheck={false} autoComplete="off" /><div className="hint">Non incollare chiavi reali: serve solo a provare il controllo.</div></div>
        <button className="btn small">Controlla il formato</button>
        {res && <ul style={{ marginTop: 12 }} aria-live="polite">{res.map((r, i) => <li key={i} className={`alert ${r.level === "ok" ? "ok" : r.level === "avviso" ? "info" : "err"}`} style={{ listStyle: "none" }}>{r.message}</li>)}</ul>}
      </form>
      <div className="card"><h2>Stato della predisposizione</h2>
        <div className="t-wrap"><table className="t"><caption className="sr">Stato della predisposizione</caption><tbody>{READINESS.map((r) => <tr key={r.label}><td><Pill tone={r.state === "locale" ? "mint" : r.state === "scritto" ? "yellow" : "pink"}>{r.state === "locale" ? "provato in locale" : r.state === "scritto" ? "scritto, non collaudato" : "mancante"}</Pill></td><td>{r.label}<br /><small>{r.note}</small></td></tr>)}</tbody></table></div>
      </div>
      <div className="card"><h2>Copertura del contratto API</h2>
        <p>{CONTRACT_METHODS.length} funzioni nel contratto. Per ciascuna, cosa esiste oggi per il servizio remoto:</p>
        <div className="t-wrap"><table className="t"><caption className="sr">Copertura per tipo</caption><tbody>{COVERAGE_ROWS.map(([k, label, tone]) => { const l = CONTRACT_METHODS.filter((m) => cov[m] === k); return <tr key={k}><td><Pill tone={tone}>{label} · {l.length}</Pill></td><td><small>{l.join(", ")}</small></td></tr>; })}</tbody></table></div>
      </div>
    </div>
  );
}
