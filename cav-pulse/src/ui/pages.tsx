import { useEffect, useState, type FormEvent } from "react";
import { AVAILABILITY, CATEGORY_LABEL, COLLAB_AREAS, FLAG_LABEL, KIND_LABEL, PROPOSAL_STATUS_LABEL, REPORT_STATUS_LABEL, SEDE_LABEL, STAGE_LABEL, TASK_LABEL, TOPICS, GROUP_STATUS_LABEL } from "../domain/labels";
import { inspectText } from "../domain/contentSafety";
import { CATEGORIES, FLAG_REASONS, SEDI, type Category, type FlagReason, type ProposalStatus } from "../domain/types";
import { MAX_INPUT_BYTES, MAX_STORED_BYTES } from "../domain/images";
import { Async, Confirm, Counter, Empty, Field, Filters, Link, cleanFilters, go, useAction, useApp, useData, Pill, Demo } from "./kit";
import { GroupItem, History, InitiativeItem, Journey, ProposalItem, ProposalStatusPill, ProgressBar, ReportItem, UpdateItem, Where, fmt } from "./parts";

export const NotFound = () => <div className="empty"><h1>Pagina non trovata</h1><p>Il collegamento non porta a nessuna schermata.</p><Link to="/" className="btn">Torna alla panoramica</Link></div>;
export const NotAllowed = () => <Empty page title="Area riservata" action={<Link to="/" className="btn">Torna alla panoramica</Link>}>Questa area è riservata a chi ha un ruolo di gestione. I permessi sono verificati a ogni operazione.</Empty>;

const Head = ({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) => (
  <div className="page-head"><div><h1>{title}</h1>{children && <p>{children}</p>}</div>{actions && <div className="row">{actions}</div>}</div>
);

/* ============ Dashboard ============ */
import { CountUp, MyImpact, Welcome } from "./extras";

export function Dashboard() {
  const { api, me } = useApp();
  const [f, setF] = useState<Record<string, string>>({});
  const s = useData(() => api.dashboard(cleanFilters(f)), [JSON.stringify(f)]);
  return (
    <>
      <div className="hero">
        <h1 style={{ marginBottom: 6 }}>Ciao, {me.alias.split(" ")[0]}.</h1>
        <p style={{ maxWidth: "62ch" }}>Qui vedi cosa sta emergendo nella scuola, cosa viene proposto e cosa sta diventando realtà. Il sostegno alle proposte esprime interesse: non è un voto ufficiale né obbliga la scuola a intervenire.</p>
        <Journey />
        {me.role === "studente" && <div className="row" style={{ marginTop: 14 }}><Link to="/segnalazioni/nuova" className="btn pink">Segnala un problema</Link><Link to="/proposte/nuova" className="btn ghost">Scrivi una proposta</Link></div>}
      </div>
      {me.role === "studente" && <><Welcome /><div style={{ height: 12 }} /><MyImpact /></>}
      <div style={{ height: 18 }} />
      <Filters value={f} onChange={setF} />
      <Async s={s}>{(d) => (
        <>
          <div className="stats">
            <div className="stat"><i className="ic" aria-hidden>◍</i><b><CountUp value={d.totals.problems} /></b><span>problemi riconosciuti</span></div>
            <div className="stat"><i className="ic" aria-hidden>✦</i><b><CountUp value={d.totals.proposals} /></b><span>proposte</span></div>
            <div className="stat"><i className="ic" aria-hidden>➜</i><b><CountUp value={d.totals.initiatives} /></b><span>iniziative</span></div>
            <div className="stat"><i className="ic" aria-hidden>✔</i><b><CountUp value={d.totals.results} /></b><span>risultati</span></div>
          </div>
          <div className="cols">
            <div>
              <div className="section-title"><h2>Problemi emergenti</h2><Link to="/problemi">Vedi tutti</Link></div>
              {d.emerging.length ? <div className="stack">{d.emerging.map((g) => <GroupItem key={g.id} g={g} />)}</div> : <Empty title="Nessun problema con questi filtri">Prova ad allargare i filtri.</Empty>}
              {d.unlinkedReports.length > 0 && <><div className="section-title"><h2>Segnalazioni recenti</h2></div><div className="stack">{d.unlinkedReports.map((r) => <ReportItem key={r.id} r={r} />)}</div></>}
              <div className="section-title"><h2>Proposte che raccolgono sostegno</h2><Link to="/proposte">Vedi tutte</Link></div>
              {d.topProposals.length ? <div className="stack">{d.topProposals.map((p) => <ProposalItem key={p.id} p={p} />)}</div> : <Empty title="Nessuna proposta in raccolta">Nessuna proposta corrisponde ai filtri.</Empty>}
            </div>
            <div>
              <div className="section-title"><h2>Stato delle proposte</h2></div>
              <div className="panel"><div className="pipe" role="img" aria-label={d.pipeline.map((x) => `${PROPOSAL_STATUS_LABEL[x.status]}: ${x.count}`).join(", ")}>
                {d.pipeline.map((x) => <div key={x.status}><i style={{ height: `${Math.max(4, x.count * 16)}px` }} />{x.count}</div>)}
              </div><small>Dalla raccolta di sostegno alla realizzazione.</small></div>
              <div className="section-title"><h2>Iniziative in corso</h2></div>
              {d.initiatives.length ? <div className="stack">{d.initiatives.map((i) => <InitiativeItem key={i.id} i={i} />)}</div> : <Empty title="Nessuna iniziativa attiva">Le iniziative nascono dalle proposte approvate.</Empty>}
              <div className="section-title"><h2>Cercano collaboratori</h2></div>
              {d.needCollaborators.length ? <div className="stack">{d.needCollaborators.map((p) => <ProposalItem key={p.id} p={p} />)}</div> : <Empty title="Nessuna richiesta aperta">Quando una proposta cerca aiuto, la trovi qui.</Empty>}
              <div className="section-title"><h2>Aggiornamenti recenti</h2><Link to="/risultati">Tutti</Link></div>
              <div className="stack">{d.updates.map((u) => <UpdateItem key={u.id} u={u} />)}</div>
            </div>
          </div>
        </>
      )}</Async>
    </>
  );
}

/* ============ Problemi ============ */
export function Problems() {
  const { api, me } = useApp();
  const [f, setF] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<"problemi" | "segnalazioni">("problemi");
  const g = useData(() => api.listGroups(cleanFilters(f)), [JSON.stringify(f)]);
  const r = useData(() => api.listReports({ ...cleanFilters(f), status: undefined }), [JSON.stringify(f)]);
  return (
    <>
      <Head title="Problemi" actions={me.role === "studente" && <Link to="/segnalazioni/nuova" className="btn pink">Segnala un problema</Link>}>
        I problemi riconosciuti raccolgono più segnalazioni sullo stesso tema. Le segnalazioni singole, già controllate dalla moderazione, sono nella seconda scheda.
      </Head>
      <div className="tabs" role="tablist">{(["problemi", "segnalazioni"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === "problemi" ? "Problemi riconosciuti" : "Segnalazioni pubblicate"}</button>)}</div>
      <Filters value={f} onChange={setF} withStatus={tab === "problemi" ? Object.entries(GROUP_STATUS_LABEL) : undefined} />
      {tab === "problemi"
        ? <Async s={g}>{(list) => list.length ? <div className="grid2">{list.map((x) => <GroupItem key={x.id} g={x} />)}</div> : <Empty title="Nessun problema trovato">Non ci sono problemi riconosciuti con questi filtri.</Empty>}</Async>
        : <Async s={r}>{(list) => list.length ? <div className="grid2">{list.map((x) => <ReportItem key={x.id} r={x} />)}</div> : <Empty title="Nessuna segnalazione trovata">Cambia i filtri o segnala tu un problema.</Empty>}</Async>}
    </>
  );
}

function FlagButton({ type, id }: { type: "report" | "proposal"; id: string }) {
  const { api } = useApp();
  const { run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<FlagReason>("dati_personali");
  return (
    <>
      <button className="btn ghost small" onClick={() => setOpen(true)}>Segnala contenuto inappropriato</button>
      {open && (
        <Confirm title="Segnala alla moderazione" onClose={() => setOpen(false)} label="Invia segnalazione" onConfirm={async () => { await run(() => api.flag(type, id, reason), "Grazie: la moderazione controllerà."); setOpen(false); }}>
          <p>Usa questa funzione per dati personali, accuse a persone o contenuti inadatti. La tua identità non viene mostrata agli altri.</p>
          <Field id="flag-r" label="Motivo"><select id="flag-r" value={reason} onChange={(e) => setReason(e.target.value as FlagReason)}>{FLAG_REASONS.map((x) => <option key={x} value={x}>{FLAG_LABEL[x]}</option>)}</select></Field>
        </Confirm>
      )}
    </>
  );
}

export function GroupPage({ id }: { id: string }) {
  const { api, me } = useApp();
  const s = useData(() => api.getGroup(id), [id]);
  const { run, busy } = useAction();
  const [ai, setAi] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<string[] | null>(null);
  return (
    <Async s={s}>{(g) => (
      <>
        <Link to="/problemi">← Problemi</Link>
        <Head title={g.title}>{g.summary}</Head>
        <div className="meta"><Pill tone="violet">{GROUP_STATUS_LABEL[g.status]}</Pill><Where {...g} />{g.widelyReported && <Pill tone="pink">Segnalato da più persone</Pill>}{g.demo && <Demo />}</div>
        <div className="alert info" style={{ marginTop: 14 }}>Il raggruppamento è stato verificato da una persona che modera. Le segnalazioni originali restano separate e consultabili. Non indichiamo quante persone hanno segnalato, per proteggerne l'identità.</div>
        <div className="cols">
          <div>
            <h2>Segnalazioni collegate</h2>
            {g.reports.length ? <div className="stack">{g.reports.map((r) => <ReportItem key={r.id} r={r} />)}</div> : <Empty title="Nessuna segnalazione pubblica">Le segnalazioni collegate non sono pubbliche.</Empty>}
          </div>
          <div className="stack">
            <div className="panel">
              <h3>Proposte su questo problema</h3>
              {g.proposalIds.length ? g.proposalIds.map((pid) => <p key={pid}><Link to={`/proposte/${pid}`}>Apri la proposta</Link></p>) : <p>Nessuna proposta ancora.</p>}
              {me.role === "studente" && <Link to={`/proposte/nuova?problema=${g.id}`} className="btn mint small">Trasforma in proposta</Link>}
            </div>
            <div className="panel">
              <h3>Sintesi automatica (facoltativa)</h3>
              <p className="hint">Assistente locale a regole fisse, non un modello linguistico: non esce nulla dal dispositivo e non valuta la veridicità.</p>
              <button className="btn ghost small" disabled={busy} onClick={async () => { const r = await run(() => api.aiSummarize(g.id)); if (r) setAi(r.value); }}>{busy ? "Elaboro…" : "Genera sintesi"}</button>
              {ai && <p style={{ marginTop: 10 }} aria-live="polite">{ai}</p>}
              <h3 style={{ marginTop: 14 }}>Idee di soluzione</h3>
              <p className="hint">Schemi fissi scelti con regole in base al tema (non un modello linguistico). Sono spunti da adattare, non decisioni né indicazioni della scuola.</p>
              <button className="btn ghost small" disabled={busy} onClick={async () => { const r = await run(() => api.aiSuggestSolutions(g.id)); if (r) setIdeas(r.value); }}>Suggerisci idee</button>
              {ideas && <ul style={{ marginTop: 10 }} aria-live="polite">{ideas.map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          </div>
        </div>
      </>
    )}</Async>
  );
}

export function ReportPage({ id }: { id: string }) {
  const { api, me } = useApp();
  const s = useData(() => api.getReport(id), [id]);
  const { run } = useAction();
  const [ask, setAsk] = useState(false);
  return (
    <Async s={s}>{(r) => (
      <>
        <Link to="/problemi">← Problemi</Link>
        <Head title={r.title} />
        <div className="meta"><Pill tone="violet">{REPORT_STATUS_LABEL[r.status]}</Pill>{r.visibility === "riservata" && <Pill tone="violet">🔒 Riservata</Pill>}<Where {...r} /><small>{fmt(r.date)}</small>{r.demo && <Demo />}</div>
        <div className="card" style={{ marginTop: 14 }}>
          <p style={{ color: "#fff", whiteSpace: "pre-wrap" }}>{r.description}</p>
          {r.image && <img className="proof" src={r.image} alt="Immagine allegata alla segnalazione" />}
          {r.mine && r.image && !r.imageApproved && <p className="hint">L'immagine è visibile solo a te e alla moderazione finché non viene approvata.</p>}
          {r.moderationNote && <div className="alert info">Messaggio della moderazione: {r.moderationNote}</div>}
          {r.flags.length > 0 && <div className="alert info"><b>Avvisi automatici per la moderazione</b> (non un giudizio): {r.flags.join(", ")}.</div>}
          {r.groupId && <p>Fa parte del problema <Link to={`/problemi/${r.groupId}`}>{r.groupTitle}</Link>.</p>}
        </div>
        {r.history.length > 0 && <><h2 style={{ marginTop: 22 }}>Cronologia</h2><History items={r.history} /></>}
        <div className="row" style={{ marginTop: 18 }}>
          {r.mine && r.status !== "ritirata" && <button className="btn ghost small" onClick={() => setAsk(true)}>Ritira la segnalazione</button>}
          {!r.mine && me.role !== "moderatore" && r.visibility === "standard" && r.status !== "in_revisione" && <FlagButton type="report" id={r.id} />}
          {r.visibility === "standard" && r.status !== "in_revisione" && me.role === "studente" && <Link to={`/proposte/nuova?segnalazione=${r.id}`} className="btn mint small">Trasforma in proposta</Link>}
        </div>
        {ask && <Confirm title="Ritirare la segnalazione?" danger label="Ritira" onClose={() => setAsk(false)} onConfirm={async () => { await run(() => api.withdrawReport(r.id), "Segnalazione ritirata."); setAsk(false); go("/mie"); }}><p>Verrà tolta da ogni elenco e l'eventuale immagine sarà eliminata.</p></Confirm>}
      </>
    )}</Async>
  );
}

/* ============ Nuova segnalazione ============ */
function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return reject(new Error("Sono ammesse solo immagini JPEG, PNG o WebP."));
    if (file.size > MAX_INPUT_BYTES) return reject(new Error("L'immagine supera 4 MB."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height); // la ricodifica elimina EXIF e posizione
      for (let q = 0.8; q > 0.2; q -= 0.15) { const d = c.toDataURL("image/jpeg", q); if (d.length * 0.75 < MAX_STORED_BYTES) return resolve(d); }
      reject(new Error("Immagine troppo pesante anche dopo la compressione."));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Immagine non leggibile.")); };
    img.src = url;
  });
}

export function NewReport() {
  const { api, me, toast } = useApp();
  const { run, busy, errors } = useAction();
  const [v, setV] = useState({ title: "", description: "", category: "ambienti" as Category, sede: "centrale", topic: TOPICS.ambienti[0], visibility: "standard" as "standard" | "riservata" });
  const [image, setImage] = useState<string | null>(null);
  const [similar, setSimilar] = useState<Awaited<ReturnType<typeof api.similarReports>>>([]);
  const [done, setDone] = useState(false);
  const set = (k: string, val: string) => setV((o) => ({ ...o, [k]: val, ...(k === "category" ? { topic: TOPICS[val as Category][0] } : {}) }));
  useEffect(() => {
    const t = setTimeout(() => { api.similarReports(v).then(setSimilar).catch(() => setSimilar([])); }, 500);
    return () => clearTimeout(t);
  }, [api, v.title, v.description, v.category, v.sede, v.topic]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = inspectText(`${v.title} ${v.description}`, v.visibility);
  if (me.role !== "studente") return <Empty page title="Solo gli studenti possono segnalare">Con un profilo di gestione puoi moderare le segnalazioni dal pannello Gestione.</Empty>;
  if (done) return <div className="card"><h1>Segnalazione inviata</h1><p>Prima di diventare visibile sarà controllata da una persona che modera. {v.visibility === "riservata" ? "Essendo riservata non verrà mai pubblicata." : ""}</p><div className="row"><Link to="/mie" className="btn">Le mie attività</Link><Link to="/" className="btn ghost">Panoramica</Link></div></div>;
  const submit = async (e: FormEvent) => { e.preventDefault(); const r = await run(() => api.createReport({ ...v, image }), "Segnalazione inviata alla moderazione."); if (r) setDone(true); };
  return (
    <>
      <Head title="Segnala un problema">Descrivi un problema concreto della vita scolastica, senza nominare persone.</Head>
      <form className="card" onSubmit={submit} noValidate>
        <div className="alert info"><b>Prima di scrivere.</b> Non inserire nomi, classi, email, telefoni o informazioni di salute. Descrivi il luogo e la situazione, non le persone. Se sei in pericolo o ti senti male, parla subito con un adulto di fiducia o chiama il 112: CAV-Pulse non è un canale di emergenza.</div>
        <fieldset style={{ border: 0, padding: 0, margin: "0 0 14px" }}><legend className="sr">Visibilità</legend>
          <div className="choice">
            <label><input type="radio" name="vis" checked={v.visibility === "standard"} onChange={() => set("visibility", "standard")} /><span>Pubblica dopo controllo<small>Compare tra i problemi, senza il tuo nome.</small></span></label>
            <label><input type="radio" name="vis" checked={v.visibility === "riservata"} onChange={() => set("visibility", "riservata")} /><span>🔒 Riservata<small>Non viene mai pubblicata: la vede solo la moderazione, senza sapere chi sei.</small></span></label>
          </div>
        </fieldset>
        <Field id="title" label="Titolo" error={errors.title}><input id="title" value={v.title} maxLength={110} onChange={(e) => set("title", e.target.value)} aria-describedby="title-e" /><Counter value={v.title} max={90} /></Field>
        <Field id="description" label="Descrizione" error={errors.description} hint="Cosa succede, dove, da quanto tempo, quali conseguenze.">
          <textarea id="description" rows={6} value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={1700} /><Counter value={v.description} max={1500} />
        </Field>
        {live.length > 0 && <div className="alert info" role="status">Il testo sembra contenere {live.map((f) => f.label).join(", ")}. {v.visibility === "standard" ? "Così com'è non potrà essere inviato come pubblica." : "La moderazione verrà avvisata."}</div>}
        <div className="grid3">
          <Field id="category" label="Categoria" error={errors.category}><select id="category" value={v.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></Field>
          <Field id="topic" label="Argomento" error={errors.topic}><select id="topic" value={v.topic} onChange={(e) => set("topic", e.target.value)}>{TOPICS[v.category].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field id="sede" label="Sede" error={errors.sede}><select id="sede" value={v.sede} onChange={(e) => set("sede", e.target.value)}>{SEDI.map((s) => <option key={s} value={s}>{SEDE_LABEL[s]}</option>)}</select></Field>
        </div>
        <Field id="image" label="Immagine (facoltativa)" error={errors.image} hint="JPEG, PNG o WebP. Viene ricodificata per eliminare posizione e dati del dispositivo. Non fotografare persone.">
          <input id="image" type="file" accept="image/jpeg,image/png,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return setImage(null); try { setImage(await resizeImage(f)); } catch (err) { toast((err as Error).message, "err"); e.target.value = ""; setImage(null); } }} />
        </Field>
        {image && <img className="proof" src={image} alt="Anteprima dell'immagine che verrà allegata" />}
        {similar.length > 0 && <div className="alert info" role="status"><b>Potrebbe esistere già una segnalazione simile</b>{similar.map((s) => <div key={s.report.id}>• <Link to={`/segnalazioni/${s.report.id}`}>{s.report.title}</Link></div>)}<small>Puoi comunque inviare la tua: la moderazione valuterà se collegarle.</small></div>}
        <div className="row end"><button className="btn pink" disabled={busy}>{busy ? "Invio…" : "Invia alla moderazione"}</button></div>
      </form>
    </>
  );
}

/* ============ Proposte ============ */
export function Proposals() {
  const { api, me } = useApp();
  const [f, setF] = useState<Record<string, string>>({});
  const [needs, setNeeds] = useState(false);
  const [sort, setSort] = useState<"sostegno" | "recenti">("sostegno");
  const s = useData(() => api.listProposals({ ...cleanFilters(f), needsCollaborators: needs, sort }), [JSON.stringify(f), needs, sort]);
  return (
    <>
      <Head title="Proposte" actions={me.role === "studente" && <Link to="/proposte/nuova" className="btn">Scrivi una proposta</Link>}>Idee concrete per migliorare la scuola. Il sostegno esprime interesse: non è una votazione ufficiale.</Head>
      <Filters value={f} onChange={setF} withStatus={Object.entries(PROPOSAL_STATUS_LABEL).filter(([k]) => k !== "bozza")} />
      <div className="row" style={{ marginBottom: 14 }}>
        <label className="check"><input type="checkbox" checked={needs} onChange={(e) => setNeeds(e.target.checked)} />Solo proposte che cercano collaboratori</label>
        <select aria-label="Ordina" style={{ width: "auto" }} value={sort} onChange={(e) => setSort(e.target.value as "sostegno" | "recenti")}><option value="sostegno">Più sostenute</option><option value="recenti">Più recenti</option></select>
      </div>
      <Async s={s}>{(l) => l.length ? <div className="grid2">{l.map((p) => <ProposalItem key={p.id} p={p} />)}</div> : <Empty title="Nessuna proposta">Nessuna proposta corrisponde ai filtri.</Empty>}</Async>
    </>
  );
}

export function ProposalPage({ id }: { id: string }) {
  const { api, me } = useApp();
  const s = useData(() => api.getProposal(id), [id]);
  const { run, busy, errors } = useAction();
  const [target, setTarget] = useState<ProposalStatus | null>(null);
  const [collab, setCollab] = useState(false);
  const [area, setArea] = useState(COLLAB_AREAS[0]); const [av, setAv] = useState(AVAILABILITY[1]);
  return (
    <Async s={s}>{(p) => (
      <>
        <Link to="/proposte">← Proposte</Link>
        <Head title={p.title} />
        <div className="meta"><ProposalStatusPill s={p.status} /><Pill tone="violet">{KIND_LABEL[p.kind]}</Pill><Where {...p} />{p.demo && <Demo />}</div>
        <ProgressBar status={p.status} />
        {p.moderation !== "approvata" && <div className="alert info">Moderazione: {p.moderation === "in_revisione" ? "in revisione, non ancora pubblica." : p.moderation === "respinta" ? "da correggere." : p.moderation === "non_inviata" ? "bozza non inviata." : "nascosta."} {p.moderationNote}</div>}
        <div className="cols">
          <div className="stack">
            <div className="card">
              <dl className="kv">
                <dt>Problema</dt><dd>{p.problem}</dd><dt>Soluzione</dt><dd>{p.solution}</dd><dt>Benefici attesi</dt><dd>{p.benefits}</dd>
                {p.resources && <><dt>Risorse</dt><dd>{p.resources}</dd></>}<dt>Difficoltà</dt><dd>{p.difficulties}</dd>
                {p.groupId && <><dt>Problema collegato</dt><dd><Link to={`/problemi/${p.groupId}`}>{p.groupTitle}</Link></dd></>}
              </dl>
            </div>
            <div className="alert info">Una proposta sostenuta dagli studenti <b>non è una decisione ufficiale</b> della scuola. Le risposte della scuola compaiono solo se inserite da persone autorizzate.</div>
            <h2>Cronologia ufficiale degli stati</h2>
            <History items={p.history} />
            {p.updates.length > 0 && <><h2>Aggiornamenti</h2><div className="stack">{p.updates.map((u) => <UpdateItem key={u.id} u={u} />)}</div></>}
          </div>
          <div className="stack">
            <div className="panel">
              <div className="support"><span className="meter"><i style={{ width: `${Math.min(100, p.supportCount * 3.3)}%` }} /></span><b style={{ fontSize: "1.4rem" }}>{p.supportCount}</b></div>
              <small>persone interessate (non è un voto)</small>
              {p.canSupport && <div style={{ marginTop: 10 }}><button className="btn support-btn" aria-pressed={p.supportedByMe} disabled={busy} onClick={() => run(() => api.toggleSupport(p.id), p.supportedByMe ? "Sostegno revocato." : "Hai espresso il tuo sostegno.")}>{p.supportedByMe ? "✓ Sostieni · revoca" : "Sostieni la proposta"}</button><p className="hint" style={{ marginTop: 6 }}>Nessuno vede chi sostiene.</p></div>}
              {p.mine && <p className="hint">Non puoi sostenere una tua proposta.</p>}
            </div>
            {p.wantsCollaborators && (
              <div className="panel"><h3>Cerca collaboratori</h3><p>Ambiti: {p.collaboratorSkills.join(", ")}.</p>
                {p.myCollaboration ? <><p>La tua richiesta: <b>{p.myCollaboration.status === "accettata" ? "accettata" : "in attesa"}</b> ({p.myCollaboration.area}).</p><button className="btn ghost small" onClick={() => run(() => api.withdrawCollaboration(p.myCollaboration!.id), "Richiesta ritirata.")}>Ritira</button></>
                  : p.canCollaborate ? <button className="btn mint small" onClick={() => setCollab(true)}>Mi interessa collaborare</button> : null}
              </div>
            )}
            {p.mine && p.status === "bozza" && <div className="panel"><button className="btn" disabled={busy} onClick={() => run(() => api.submitProposal(p.id), "Proposta inviata alla moderazione.")}>Invia alla moderazione</button><p className="hint">Non sarà pubblica finché non viene controllata.</p></div>}
            {p.transitions.length > 0 && <div className="panel"><h3>Cambia stato</h3><p className="hint">Ogni cambiamento richiede una motivazione e viene registrato.</p><div className="stack">{p.transitions.map((t) => <button key={t} className={`btn small ${t === "archiviata" || t === "non_realizzabile" ? "ghost" : ""}`} onClick={() => setTarget(t)}>{PROPOSAL_STATUS_LABEL[t]}</button>)}</div></div>}
            {p.initiativeId && <Link to={`/iniziative/${p.initiativeId}`} className="btn mint">Vai all'iniziativa</Link>}
            {!p.mine && p.moderation === "approvata" && <FlagButton type="proposal" id={p.id} />}
          </div>
        </div>
        {target && <Confirm title={`Passa a “${PROPOSAL_STATUS_LABEL[target]}”`} minReason={10} label="Registra il cambiamento" onClose={() => setTarget(null)} onConfirm={async (reason) => { const r = await run(() => api.changeStatus(p.id, target, reason), "Stato aggiornato."); if (r) setTarget(null); }}><p>Autore: {me.alias} · il cambiamento comparirà nella cronologia pubblica con il tuo ruolo (non il tuo nome).</p>{errors.reason && <div className="error">{errors.reason}</div>}</Confirm>}
        {collab && <Confirm title="Mi interessa collaborare" label="Invia la richiesta" onClose={() => setCollab(false)} onConfirm={async () => { const r = await run(() => api.requestCollaboration(p.id, area, av), "Richiesta inviata."); if (r) setCollab(false); }}>
          <p>Non c'è messaggistica privata: la richiesta indica solo ambito e disponibilità e la vede chi coordina.</p>
          <Field id="area" label="Ambito"><select id="area" value={area} onChange={(e) => setArea(e.target.value)}>{(p.collaboratorSkills.length ? p.collaboratorSkills : COLLAB_AREAS).map((a) => <option key={a}>{a}</option>)}</select></Field>
          <Field id="av" label="Disponibilità"><select id="av" value={av} onChange={(e) => setAv(e.target.value)}>{AVAILABILITY.map((a) => <option key={a}>{a}</option>)}</select></Field>
        </Confirm>}
      </>
    )}</Async>
  );
}

export function NewProposal({ groupId, reportId }: { groupId: string | null; reportId: string | null }) {
  const { api, me } = useApp();
  const { run, busy, errors } = useAction();
  const base = { title: "", problem: "", solution: "", benefits: "", resources: "", difficulties: "", kind: "collettiva", category: "ambienti" as Category, sede: "centrale", topic: TOPICS.ambienti[0], wantsCollaborators: false, collaboratorSkills: [] as string[], groupId: groupId };
  const [v, setV] = useState(base);
  const [note, setNote] = useState("");
  const set = (k: string, val: unknown) => setV((o) => ({ ...o, [k]: val, ...(k === "category" ? { topic: TOPICS[val as Category][0] } : {}) }));
  useEffect(() => {
    if (groupId) api.getGroup(groupId).then((g) => setV((o) => ({ ...o, category: g.category, sede: g.sede, topic: g.topic, problem: g.summary.slice(0, 1000), title: "" })), () => undefined);
    if (reportId) api.getReport(reportId).then((r) => setV((o) => ({ ...o, category: r.category, sede: r.sede, topic: r.topic, problem: r.title + ". " + r.description.slice(0, 600) })), () => undefined);
  }, [api, groupId, reportId]);
  if (me.role !== "studente") return <Empty title="Solo gli studenti scrivono proposte">I ruoli di gestione valutano le proposte, non le scrivono.</Empty>;
  const help = async () => {
    if (!reportId) return setNote("Per i suggerimenti parti da una segnalazione pubblicata (“Trasforma in proposta”).");
    const r = await run(() => api.aiProposalDraft(reportId));
    if (r) { setV((o) => ({ ...o, solution: o.solution || r.value.solution, benefits: o.benefits || r.value.benefits })); setNote("Bozza generata dall'assistente locale: è solo un punto di partenza, riscrivila con le tue parole."); }
  };
  const rephrase = async () => { const r = await run(() => api.aiRephrase(v.solution)); if (r) { set("solution", r.value); setNote("Testo riformulato dall'assistente locale: controlla che dica ciò che intendi."); } };
  const save = async (e: FormEvent, send: boolean) => {
    e.preventDefault();
    const d = await run(() => api.createDraft(v));
    if (d) { if (send) await run(() => api.submitProposal(d.id), "Proposta inviata alla moderazione."); else await run(async () => 0, "Bozza salvata."); go(`/proposte/${d.id}`); }
  };
  const T = (k: keyof typeof v, label: string, rows: number, max: number, hint?: string) => (
    <Field id={k} label={label} error={errors[k]} hint={hint}><textarea id={k} rows={rows} maxLength={max + 200} value={v[k] as string} onChange={(e) => set(k, e.target.value)} /><Counter value={v[k] as string} max={max} /></Field>
  );
  return (
    <>
      <Head title="Scrivi una proposta">Trasforma un problema in un'idea concreta e realizzabile.</Head>
      <form className="card" onSubmit={(e) => save(e, true)} noValidate>
        <Field id="title" label="Titolo" error={errors.title}><input id="title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={110} /><Counter value={v.title} max={90} /></Field>
        {T("problem", "Problema affrontato", 4, 1000)}
        {T("solution", "Soluzione suggerita", 5, 1500)}
        <div className="row"><button type="button" className="btn ghost small" onClick={help}>Suggerisci una bozza (assistente locale)</button><button type="button" className="btn ghost small" disabled={v.solution.length < 10} onClick={rephrase}>Riformula la soluzione</button></div>
        {note && <div className="alert info" role="status" style={{ marginTop: 10 }}>{note}</div>}
        {T("benefits", "Benefici attesi", 3, 800)}
        {T("resources", "Risorse eventualmente necessarie", 2, 600)}
        {T("difficulties", "Difficoltà di realizzazione", 3, 600)}
        <div className="grid3">
          <Field id="kind" label="Tipo" error={errors.kind}><select id="kind" value={v.kind} onChange={(e) => set("kind", e.target.value)}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field id="category" label="Categoria"><select id="category" value={v.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></Field>
          <Field id="sede" label="Sede"><select id="sede" value={v.sede} onChange={(e) => set("sede", e.target.value)}>{SEDI.map((s) => <option key={s} value={s}>{SEDE_LABEL[s]}</option>)}</select></Field>
        </div>
        <Field id="topic" label="Argomento"><select id="topic" value={v.topic} onChange={(e) => set("topic", e.target.value)}>{TOPICS[v.category].map((t) => <option key={t}>{t}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={v.wantsCollaborators} onChange={(e) => set("wantsCollaborators", e.target.checked)} />Cerco persone che collaborino</label>
        {v.wantsCollaborators && <Field id="skills" label="In quali ambiti?" error={errors.collaboratorSkills}><div className="row">{COLLAB_AREAS.map((a) => <label key={a} className="check"><input type="checkbox" checked={v.collaboratorSkills.includes(a)} onChange={(e) => set("collaboratorSkills", e.target.checked ? [...v.collaboratorSkills, a] : v.collaboratorSkills.filter((x) => x !== a))} />{a}</label>)}</div></Field>}
        <p className="hint" style={{ marginTop: 12 }}>Dopo l'invio la proposta è controllata dalla moderazione, poi raccoglie sostegno. Non è una decisione della scuola.</p>
        <div className="row end"><button type="button" className="btn ghost" disabled={busy} onClick={(e) => save(e as unknown as FormEvent, false)}>Salva come bozza</button><button className="btn" disabled={busy}>{busy ? "Invio…" : "Invia alla moderazione"}</button></div>
      </form>
    </>
  );
}

/* ============ Iniziative, risultati, mie, info ============ */
export function Initiatives() {
  const { api } = useApp();
  const [f, setF] = useState<Record<string, string>>({});
  const s = useData(() => api.listInitiatives(cleanFilters(f)), [JSON.stringify(f)]);
  return (
    <>
      <Head title="Iniziative">Quando una proposta viene approvata da chi ne ha l'autorità, può diventare un'iniziativa con attività da svolgere insieme.</Head>
      <Filters value={f} onChange={setF} withStatus={Object.entries(STAGE_LABEL)} />
      <Async s={s}>{(l) => l.length ? <div className="grid2">{l.map((i) => <InitiativeItem key={i.id} i={i} />)}</div> : <Empty title="Nessuna iniziativa">Le iniziative compaiono dopo l'approvazione di una proposta.</Empty>}</Async>
    </>
  );
}

export function InitiativePage({ id }: { id: string }) {
  const { api } = useApp();
  const s = useData(() => api.getInitiative(id), [id]);
  const { run } = useAction();
  const [task, setTask] = useState(""); const [stage, setStage] = useState<"in_corso" | "conclusa" | "sospesa" | null>(null);
  const [u, setU] = useState({ kind: "aggiornamento", title: "", body: "" });
  return (
    <Async s={s}>{(i) => (
      <>
        <Link to="/iniziative">← Iniziative</Link>
        <Head title={i.title}>{i.description}</Head>
        <div className="meta"><Pill tone="violet">{STAGE_LABEL[i.stage]}</Pill><Where {...i} />{i.demo && <Demo />}</div>
        {i.outcome && <div className="alert ok" style={{ marginTop: 12 }}><b>Esito:</b> {i.outcome}</div>}
        <p style={{ marginTop: 10 }}>Nasce dalla proposta <Link to={`/proposte/${i.proposalId}`}>{i.proposalTitle}</Link>.</p>
        <div className="cols">
          <div className="stack">
            <h2>Attività</h2>
            {i.tasks.length ? i.tasks.map((t) => (
              <div className="panel row between" key={t.id}><span><b>{t.title}</b><br /><small>{TASK_LABEL[t.status]}{t.mine ? " · tua" : ""}{t.assignee ? ` · ${t.assignee}` : ""}</small></span>
                <span className="row">
                  {t.status === "da_fare" && i.isMember && !i.canManage && <button className="btn small" onClick={() => run(() => api.taskAction(t.id, "prendi"), "Attività presa in carico.")}>La faccio io</button>}
                  {t.status === "assegnata" && (t.mine || i.canManage) && <><button className="btn small mint" onClick={() => run(() => api.taskAction(t.id, "completa"), "Attività completata.")}>Fatta</button><button className="btn small ghost" onClick={() => run(() => api.taskAction(t.id, "lascia"))}>Lascia</button></>}
                </span></div>
            )) : <Empty title="Nessuna attività">Chi coordina può aggiungerne.</Empty>}
            {!i.isMember && !i.canManage && i.wantsCollaborators && <div className="alert info">Per occuparti di un'attività devi prima manifestare interesse e venire accettato dalla <Link to={`/proposte/${i.proposalId}`}>pagina della proposta</Link>.</div>}
            {i.canManage && i.stage !== "conclusa" && <form className="row" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.addTask(i.id, task), "Attività aggiunta.")) setTask(""); }}><input aria-label="Nuova attività" placeholder="Nuova attività" value={task} maxLength={90} onChange={(e) => setTask(e.target.value)} style={{ flex: 1 }} /><button className="btn small">Aggiungi</button></form>}
            <h2>Aggiornamenti</h2>
            {i.updates.length ? i.updates.map((x) => <UpdateItem key={x.id} u={x} />) : <p>Nessun aggiornamento.</p>}
            <h2>Cronologia</h2><History items={i.history} />
          </div>
          {i.canManage && <div className="stack">
            <div className="panel"><h3>Fase</h3><div className="row">{(["in_corso", "sospesa", "conclusa"] as const).map((x) => <button key={x} className="btn small ghost" disabled={i.stage === x || i.stage === "conclusa"} onClick={() => setStage(x)}>{STAGE_LABEL[x]}</button>)}</div></div>
            <form className="panel" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.postUpdate(i.proposalId, u), "Aggiornamento pubblicato.")) setU({ kind: "aggiornamento", title: "", body: "" }); }}>
              <h3>Pubblica un aggiornamento</h3><p className="hint">Firmato con il tuo ruolo. Nel prototipo il testo è dimostrativo.</p>
              <Field id="uk" label="Tipo"><select id="uk" value={u.kind} onChange={(e) => setU({ ...u, kind: e.target.value })}><option value="aggiornamento">Aggiornamento</option><option value="risultato">Risultato</option></select></Field>
              <Field id="ut" label="Titolo"><input id="ut" value={u.title} onChange={(e) => setU({ ...u, title: e.target.value })} maxLength={90} /></Field>
              <Field id="ub" label="Testo"><textarea id="ub" rows={4} value={u.body} onChange={(e) => setU({ ...u, body: e.target.value })} maxLength={800} /></Field>
              <button className="btn small">Pubblica</button>
            </form>
          </div>}
        </div>
        {stage && <StageDialog stage={stage} onClose={() => setStage(null)} onSave={async (reason, outcome) => { if (await run(() => api.setStage(i.id, stage, reason, outcome), "Fase aggiornata.")) setStage(null); }} />}
      </>
    )}</Async>
  );
}

function StageDialog({ stage, onClose, onSave }: { stage: "in_corso" | "conclusa" | "sospesa"; onClose: () => void; onSave: (reason: string, outcome?: string) => void }) {
  const [outcome, setOutcome] = useState("");
  return <Confirm title={`Passa a “${STAGE_LABEL[stage]}”`} minReason={10} onClose={onClose} onConfirm={(r) => onSave(r, outcome)}>
    {stage === "conclusa" && <Field id="out" label="Esito (cosa è stato realizzato)"><textarea id="out" rows={3} value={outcome} onChange={(e) => setOutcome(e.target.value)} maxLength={600} /></Field>}
  </Confirm>;
}

export function Results() {
  const { api } = useApp();
  const u = useData(() => api.listUpdates(), []);
  const p = useData(() => api.listProposals({ status: "realizzata" }), []);
  return (
    <>
      <Head title="Aggiornamenti e risultati">Cosa è successo dopo le proposte. Nel prototipo tutti gli aggiornamenti sono esempi dimostrativi: nessuna risposta è della scuola.</Head>
      <h2>Miglioramenti realizzati</h2>
      <Async s={p}>{(l) => l.length ? <div className="grid2">{l.map((x) => <ProposalItem key={x.id} p={x} />)}</div> : <Empty title="Ancora nessun risultato">I miglioramenti realizzati compariranno qui.</Empty>}</Async>
      <h2 style={{ marginTop: 26 }}>Ultimi aggiornamenti</h2>
      <Async s={u}>{(l) => l.length ? <div className="grid2">{l.map((x) => <UpdateItem key={x.id} u={x} />)}</div> : <Empty title="Nessun aggiornamento">Nessun aggiornamento pubblicato.</Empty>}</Async>
    </>
  );
}

export function Mine() {
  const { api, me } = useApp();
  const r = useData(() => api.myReports(), []);
  const p = useData(() => api.myProposals(), []);
  if (me.role !== "studente") return <Empty title="Nessuna attività personale">I profili di gestione lavorano dal pannello Gestione.</Empty>;
  return (
    <>
      <Head title="Le mie attività">Qui vedi solo tu le tue segnalazioni e proposte, con lo stato della moderazione.</Head>
      <h2>Segnalazioni</h2>
      <Async s={r}>{(l) => l.length ? <div className="grid2">{l.map((x) => <ReportItem key={x.id} r={x} />)}</div> : <Empty title="Nessuna segnalazione" action={<Link to="/segnalazioni/nuova" className="btn">Segnala un problema</Link>}>Non hai ancora inviato segnalazioni.</Empty>}</Async>
      <h2 style={{ marginTop: 26 }}>Proposte e bozze</h2>
      <Async s={p}>{(l) => l.length ? <div className="grid2">{l.map((x) => <ProposalItem key={x.id} p={x} />)}</div> : <Empty title="Nessuna proposta" action={<Link to="/proposte/nuova" className="btn">Scrivi una proposta</Link>}>Non hai ancora scritto proposte.</Empty>}</Async>
    </>
  );
}

export function Info() {
  const { api, me, toast, refreshMe } = useApp();
  const [ask, setAsk] = useState<"reset" | "delete" | null>(null);
  const exportData = async () => {
    const d = await api.exportMyData();
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "cav-pulse-miei-dati-demo.json"; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <>
      <Head title="Regole, privacy e dati">Come funziona CAV-Pulse e come proteggiamo chi partecipa.</Head>
      <div className="alert err"><b>Bozza non definitiva.</b> Titolare del trattamento, base giuridica, DPO e tempi di conservazione sono ancora da confermare con il Liceo Cavour. Questo prototipo non tratta dati reali. I testi completi sono nella cartella <code>docs/legale</code>.</div>
      <div className="grid2">
        <div className="card"><h2>Regole di partecipazione</h2><ul><li>Parla di situazioni e luoghi, <b>mai di persone</b>.</li><li>Niente nomi, classi, contatti, informazioni di salute.</li><li>Una proposta sostenuta non è una decisione della scuola.</li><li>Ogni contenuto è controllato da una persona prima di essere pubblico.</li><li>Le segnalazioni abusive possono essere segnalate e comportano la sospensione.</li></ul></div>
        <div className="card"><h2>Cosa non mostriamo mai</h2><ul><li>Chi ha scritto una segnalazione o una proposta.</li><li>Chi ha sostenuto una proposta o collabora.</li><li>Il numero di persone dietro un problema, se piccolo.</li><li>Le segnalazioni riservate, nemmeno in forma aggregata.</li></ul></div>
        <div className="card"><h2>Assistente (facoltativo)</h2><p>In questa versione l'assistente usa regole locali: nessun testo esce dal tuo dispositivo e funziona senza servizi esterni. Non stabilisce la verità di una segnalazione, non assegna colpe, non decide le priorità e non scrive a nome della scuola. Le segnalazioni riservate non vengono mai elaborate.</p></div>
        <div className="card"><h2>I tuoi dati</h2><p>Puoi scaricare i tuoi dati o cancellare il tuo account dimostrativo.</p><div className="row"><button className="btn ghost small" onClick={exportData}>Scarica i miei dati</button>{me.role === "studente" && <button className="btn pink small" onClick={() => setAsk("delete")}>Cancella il mio account</button>}<button className="btn ghost small" onClick={() => setAsk("reset")}>Ripristina dati dimostrativi</button></div></div>
      </div>
      {ask && <Confirm danger title={ask === "reset" ? "Ripristinare i dati dimostrativi?" : "Cancellare il tuo account?"} label="Conferma" onClose={() => setAsk(null)} onConfirm={async () => { if (ask === "reset") await api.resetDemo(); else await api.deleteMyAccount(); toast(ask === "reset" ? "Dati ripristinati." : "Account cancellato."); refreshMe(); setAsk(null); go("/"); }}><p>{ask === "reset" ? "Tutte le modifiche fatte in questo browser andranno perse." : "Segnalazioni riservate e bozze saranno eliminate; i contenuti già pubblici perderanno l'autore. L'operazione non si può annullare."}</p></Confirm>}
    </>
  );
}
