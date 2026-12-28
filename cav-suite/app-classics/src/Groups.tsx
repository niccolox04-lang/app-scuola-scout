// Gruppi di studio: spazio dedicato (elenco + area di lavoro). Privati (codice), anonimi (alias), senza contatti.
import { useEffect, useRef, useState } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";
import { LEGAL_VERSION } from "./legal/config";
import { copyText } from "./ui/copy";
import { toast } from "./ui/fx";

type G = { group_id: string; name: string; subject: string; description: string | null; role: string; members: number; last_message_at: string | null };
type Info = { name: string; subject: string; description: string | null; join_code: string | null; max_members: number; members: number; my_alias: string; my_role: string };
type Mem = { alias: string; role: string; is_me: boolean; joined_at: string };
type Msg = { id: number; created_at: string; body: string; alias: string; mine: boolean };
type Voc = { id: number; lang: string; lemma: string; tr: string; by_alias: string; mine: boolean };
type Tab = "chat" | "voc" | "mem" | "imp";

const ERR: [RegExp, string][] = [
  [/invalid_code/, "Codice non valido."], [/too_many_attempts/, "Troppi tentativi a vuoto: riprova tra 10 minuti."],
  [/group_full/, "Il gruppo è pieno."], [/too_many_groups/, "Puoi far parte di al massimo 5 gruppi."],
  [/contact_info_not_allowed/, "Niente contatti (email, telefono, link, social) nei gruppi."],
  [/rate_limited/, "Scrivi più piano: aspetta un minuto."], [/bad_alias/, "Alias non valido (3–20 caratteri, niente contatti)."],
  [/not_owner/, "Solo il proprietario può farlo."], [/not_member/, "Non fai parte di questo gruppo."],
];
const friendly = (e: unknown) => { const m = String((e as { message?: string })?.message ?? ""); return ERR.find(([r]) => r.test(m))?.[1] ?? "Operazione non riuscita."; };
const SUBJ: Record<string, string> = { latino: "Latino", greco: "Greco", entrambi: "Latino e greco" };
const SUBJ_COLOR: Record<string, string> = { latino: "#e63e7a", greco: "#7650e9", entrambi: "#22a6c4" };
const when = (d: string | null) => (d ? new Date(d).toLocaleDateString("it", { day: "2-digit", month: "short" }) : "nessun messaggio");

function Rules({ uid, onDone }: { uid: string; onDone: () => void }) {
  const [ok, setOk] = useState(false);
  const accept = async () => {
    const sb = await getSupabase();
    const { error } = await sb.from("classics_consensi").upsert({ user_id: uid, doc: "regole_gruppi", version: LEGAL_VERSION, age_confirmed: true }, { onConflict: "user_id,doc,version", ignoreDuplicates: true });
    if (error) { toast("Non riesco a registrare l'accettazione", "err"); return; }
    try { localStorage.setItem(`cav-cons-grp:${uid}`, "1"); } catch { /* */ }
    onDone();
  };
  return <div className="gp-rules">
    <div className="gp-hero-ic" aria-hidden="true">👥</div>
    <h2>Gruppi di studio</h2>
    <p className="gp-muted">Piccoli gruppi di compagni per ripassare insieme. Prima di entrare, leggi le regole.</p>
    <ul className="gp-list-rules">
      <li><b>Solo su invito:</b> si entra con il codice del proprietario. Non esistono gruppi pubblici.</li>
      <li><b>Anonimi:</b> nelle chat e nel vocabolario si usa solo l'alias. Niente nome, email, telefono, link o social.</li>
      <li><b>Corretti:</b> niente materiale protetto, niente compiti da copiare, niente insulti o molestie.</li>
      <li><b>Moderati:</b> puoi segnalare un messaggio; il gestore lo esamina. Il proprietario può rimuovere un membro.</li>
      <li><b>Minorenni:</b> parlane con un genitore prima di unirti.</li>
    </ul>
    <label className="gp-check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>Ho letto e accetto le regole dei gruppi di studio.</span></label>
    <button className="gp-cta" disabled={!ok} onClick={accept}>Accetto e continuo</button>
  </div>;
}

function Chat({ id, alias }: { id: string; alias: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]), [txt, setTxt] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), last = useRef(0), end = useRef<HTMLDivElement>(null);
  const poll = async () => { try { const sb = await getSupabase(); const r = await sb.rpc("group_messages_list", { p_group: id, p_after: last.current }); if (r.error || !r.data) return; const rows = r.data as Msg[]; if (rows.length) { last.current = rows[rows.length - 1].id; setMsgs((m) => [...m, ...rows]); } } catch { /* */ } };
  useEffect(() => { last.current = 0; setMsgs([]); void poll(); const t = setInterval(() => { if (document.visibilityState === "visible") void poll(); }, 4000); return () => clearInterval(t); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [msgs.length]);
  const send = async () => { const b = txt.trim(); if (!b || busy) return; setBusy(true); setErr(""); const sb = await getSupabase(); const r = await sb.rpc("send_group_message", { p_group: id, p_body: b }); setBusy(false); if (r.error) { setErr(friendly(r.error)); return; } setTxt(""); void poll(); };
  const report = async (m: Msg) => { const reason = prompt("Perché lo segnali? (3–500 caratteri)"); if (!reason || reason.trim().length < 3) return; const sb = await getSupabase(); const r = await sb.rpc("report_group_message", { p_group: id, p_message: m.id, p_reason: reason.trim() }); toast(r.error ? friendly(r.error) : "Segnalazione inviata", r.error ? "err" : "ok"); };
  return <div className="gp-chat">
    <div className="gp-alias-line">Scrivi come <b>{alias}</b></div>
    <div className="gp-log" aria-live="polite">
      {msgs.length === 0 && <div className="gp-empty-chat"><b>Nessun messaggio ancora</b><p>Proponi di ripassare insieme una versione, un paradigma o un autore.</p></div>}
      {msgs.map((m) => <div key={m.id} className={`gp-msg ${m.mine ? "me" : "them"}`}>
        {!m.mine && <small className="gp-msg-who">{m.alias}</small>}
        <span>{m.body}</span>
        {!m.mine && <button className="gp-report" onClick={() => report(m)} aria-label="Segnala questo messaggio">segnala</button>}
      </div>)}
      <div ref={end} />
    </div>
    <div className="gp-compose"><textarea value={txt} rows={1} maxLength={1000} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Scrivi al gruppo…" aria-label="Messaggio" />
      <button className="gp-send" disabled={busy || !txt.trim()} onClick={send} aria-label="Invia">➤</button></div>
    {err && <p role="alert" className="gp-err">{err}</p>}
  </div>;
}

function Vocab({ id, owner }: { id: string; owner: boolean }) {
  const [list, setList] = useState<Voc[]>([]), [lang, setLang] = useState("lat"), [lemma, setLemma] = useState(""), [tr, setTr] = useState("");
  const load = async () => { const sb = await getSupabase(); const r = await sb.rpc("group_vocab_list", { p_group: id }); if (!r.error) setList((r.data as Voc[]) ?? []); };
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => { if (!lemma.trim() || !tr.trim()) return; const sb = await getSupabase(); const r = await sb.rpc("group_vocab_add", { p_group: id, p_lang: lang, p_lemma: lemma.trim(), p_tr: tr.trim() }); if (r.error) { toast(friendly(r.error), "err"); return; } setLemma(""); setTr(""); void load(); };
  const remove = async (v: Voc) => { const sb = await getSupabase(); await sb.rpc("group_vocab_remove", { p_group: id, p_id: v.id }); void load(); };
  return <div className="gp-voc">
    <div className="gp-voc-add"><select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Lingua"><option value="lat">Latino</option><option value="grc">Greco</option></select>
      <input value={lemma} onChange={(e) => setLemma(e.target.value)} placeholder="Parola" aria-label="Parola" /><input value={tr} onChange={(e) => setTr(e.target.value)} placeholder="Significato" aria-label="Significato" /><button className="gp-cta" onClick={add}>Aggiungi</button></div>
    <div className="gp-voc-bar"><span className="gp-muted">{list.length} parole condivise</span><button onClick={() => copyText(list.map((v) => `${v.lemma} — ${v.tr}`).join("\n"))}>Copia elenco</button></div>
    <ul className="gp-voc-list">{list.map((v) => <li key={v.id}><div><b>{v.lemma}</b> <span>{v.tr}</span><small>{v.by_alias}</small></div>
      {(v.mine || owner) && <button className="gp-x" onClick={() => remove(v)} aria-label={`Togli ${v.lemma}`}>✕</button>}</li>)}</ul>
    {list.length === 0 && <p className="gp-muted">Il vocabolario è vuoto: aggiungi la prima parola.</p>}
  </div>;
}

function GroupView({ id, onBack, onLeft }: { id: string; onBack: () => void; onLeft: () => void }) {
  const [info, setInfo] = useState<Info | null>(null), [mem, setMem] = useState<Mem[]>([]), [tab, setTab] = useState<Tab>("chat"), [alias, setAlias] = useState("");
  const load = async () => { const sb = await getSupabase(); const [i, m] = await Promise.all([sb.rpc("group_info", { p_group: id }), sb.rpc("group_members_list", { p_group: id })]); if (i.error || !i.data) { toast(friendly(i.error), "err"); onBack(); return; } const row = (i.data as Info[])[0]; setInfo(row); setAlias(row.my_alias); setMem((m.data as Mem[]) ?? []); };
  useEffect(() => { setTab("chat"); void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return <div className="gp-skel" aria-label="Caricamento" />;
  const owner = info.my_role === "owner";
  const saveAlias = async () => { const sb = await getSupabase(); const r = await sb.rpc("set_group_alias", { p_group: id, p_alias: alias.trim() }); if (r.error) toast(friendly(r.error), "err"); else { toast("Alias aggiornato", "ok"); void load(); } };
  const leave = async () => { if (!confirm(owner ? "Sei il proprietario: il ruolo passa a un altro membro. Uscire?" : "Uscire dal gruppo?")) return; const sb = await getSupabase(); await sb.rpc("leave_group", { p_group: id }); onLeft(); };
  const kick = async (a: string) => { if (!confirm(`Rimuovere ${a} dal gruppo?`)) return; const sb = await getSupabase(); const r = await sb.rpc("remove_group_member", { p_group: id, p_alias: a }); if (r.error) toast(friendly(r.error), "err"); else void load(); };
  const regen = async () => { if (!confirm("Creare un nuovo codice? Quello vecchio smette di funzionare.")) return; const sb = await getSupabase(); const r = await sb.rpc("regen_group_code", { p_group: id }); if (!r.error) { toast("Nuovo codice creato", "ok"); void load(); } };
  const close = async () => { if (!confirm("Chiudere definitivamente il gruppo? Nessuno potrà più scrivere.")) return; const sb = await getSupabase(); await sb.rpc("close_group", { p_group: id }); onLeft(); };
  const color = SUBJ_COLOR[info.subject] ?? "#7650e9";
  return <div className="gp-view" style={{ ["--gc" as string]: color }}>
    <header className="gp-view-head">
      <button className="gp-back" onClick={onBack} aria-label="Torna all'elenco">←</button>
      <div className="gp-view-title"><b>{info.name}</b><small>{SUBJ[info.subject]} · {info.members}/{info.max_members} membri</small></div>
      <span className="gp-pill">{owner ? "Proprietario" : "Membro"}</span>
    </header>
    {info.description && <p className="gp-desc">{info.description}</p>}
    <nav className="gp-tabs" role="tablist">{([["chat", "Chat"], ["voc", "Vocabolario"], ["mem", "Membri"], ["imp", "Impostazioni"]] as const).map(([k, l]) =>
      <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>
    {tab === "chat" && <Chat id={id} alias={info.my_alias} />}
    {tab === "voc" && <Vocab id={id} owner={owner} />}
    {tab === "mem" && <ul className="gp-members">{mem.map((m) => <li key={m.alias}>
      <span className="gp-av" aria-hidden="true">{m.alias.slice(-2)}</span>
      <div><b>{m.alias}{m.is_me && <em> (tu)</em>}</b><small>{m.role === "owner" ? "proprietario" : "membro"}</small></div>
      {owner && !m.is_me && <button className="gp-x" onClick={() => kick(m.alias)}>Rimuovi</button>}</li>)}</ul>}
    {tab === "imp" && <div className="gp-settings">
      <section><b>Il tuo alias</b><p className="gp-muted">È l'unico nome che gli altri vedono.</p>
        <div className="gp-row"><input value={alias} maxLength={20} onChange={(e) => setAlias(e.target.value)} aria-label="Alias" /><button onClick={saveAlias}>Salva</button></div></section>
      {owner && <section><b>Codice d'ingresso</b><p className="gp-muted">Condividilo solo con chi conosci. Chi ce l'ha può entrare.</p>
        <div className="gp-row"><code className="gp-code">{info.join_code}</code><button onClick={() => copyText(info.join_code ?? "")}>Copia</button><button onClick={regen}>Nuovo codice</button></div></section>}
      <section className="gp-danger-zone"><b>Zona rischio</b>
        <div className="gp-row"><button onClick={leave}>Esci dal gruppo</button>{owner && <button className="gp-danger" onClick={close}>Chiudi il gruppo</button>}</div></section>
    </div>}
  </div>;
}

export default function Groups({ uid }: { uid: string }) {
  const [rules, setRules] = useState<boolean | null>(null), [list, setList] = useState<G[] | null>(null), [open, setOpen] = useState<string | null>(null), [mode, setMode] = useState<"none" | "new" | "join">("none");
  const [f, setF] = useState({ name: "", subject: "entrambi", desc: "" }), [code, setCode] = useState(""), [busy, setBusy] = useState(false);
  const load = async () => { const sb = await getSupabase(); const r = await sb.rpc("my_groups"); setList(r.error ? [] : (r.data as G[]) ?? []); };
  useEffect(() => { (async () => {
    if (!supabaseConfigured) return;
    let ok = false; try { ok = localStorage.getItem(`cav-cons-grp:${uid}`) === "1"; } catch { /* */ }
    if (!ok) { const sb = await getSupabase(); const r = await sb.from("classics_consensi").select("doc").eq("user_id", uid).eq("doc", "regole_gruppi").eq("version", LEGAL_VERSION); ok = !r.error && (r.data?.length ?? 0) > 0; }
    setRules(ok); if (ok) void load();
  })(); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (rules === null) return <div className="gp-skel" aria-label="Caricamento" />;
  if (!rules) return <Rules uid={uid} onDone={() => { setRules(true); void load(); }} />;
  const create = async () => { setBusy(true); const sb = await getSupabase(); const r = await sb.rpc("create_group", { p_name: f.name.trim(), p_subject: f.subject, p_desc: f.desc.trim() }); setBusy(false); if (r.error) { toast(friendly(r.error), "err"); return; } setMode("none"); setF({ name: "", subject: "entrambi", desc: "" }); await load(); setOpen(r.data as string); };
  const join = async () => { setBusy(true); const sb = await getSupabase(); const r = await sb.rpc("join_group", { p_code: code.trim() }); setBusy(false); if (r.error || !r.data) { toast(r.error ? friendly(r.error) : "Codice non valido.", "err"); return; } setCode(""); setMode("none"); toast("Sei entrato nel gruppo", "ok"); await load(); setOpen(r.data as string); };

  return <div className={`gp-page ${open ? "has-open" : ""}`}>
    <aside className="gp-side">
      <div className="gp-side-head"><div><b>I tuoi gruppi</b><small>{list ? `${list.length} di 5` : "…"}</small></div></div>
      <div className="gp-actions">
        <button className="gp-cta" onClick={() => setMode(mode === "new" ? "none" : "new")} aria-expanded={mode === "new"}>+ Crea gruppo</button>
        <button onClick={() => setMode(mode === "join" ? "none" : "join")} aria-expanded={mode === "join"}>Entra con codice</button>
      </div>
      {mode === "new" && <div className="gp-form">
        <input value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Nome (es. Latino 3A · Cesare)" aria-label="Nome del gruppo" />
        <select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} aria-label="Materia"><option value="entrambi">Latino e greco</option><option value="latino">Latino</option><option value="greco">Greco</option></select>
        <input value={f.desc} maxLength={200} onChange={(e) => setF({ ...f, desc: e.target.value })} placeholder="Descrizione (facoltativa, niente contatti)" aria-label="Descrizione" />
        <button className="gp-cta" disabled={busy || f.name.trim().length < 3} onClick={create}>Crea</button></div>}
      {mode === "join" && <div className="gp-form">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODICE" aria-label="Codice" className="gp-code-input" />
        <button className="gp-cta" disabled={busy || code.trim().length < 6} onClick={join}>Entra</button></div>}
      {list === null && <div className="gp-skel" />}
      {list?.length === 0 && <div className="gp-empty"><div aria-hidden="true">👥</div><b>Nessun gruppo ancora</b><p>Crealo e invita i compagni con il codice, oppure entra con un codice ricevuto.</p></div>}
      <ul className="gp-cards">{list?.map((g) => <li key={g.group_id}><button className={`gp-card ${open === g.group_id ? "on" : ""}`} style={{ ["--gc" as string]: SUBJ_COLOR[g.subject] }} onClick={() => setOpen(g.group_id)}>
        <span className="gp-card-bar" aria-hidden="true" />
        <span className="gp-card-body"><b>{g.name}</b><small>{SUBJ[g.subject]} · {g.members} membri</small><small>ultimo messaggio: {when(g.last_message_at)}</small></span>
        <span className="gp-card-role">{g.role === "owner" ? "tuo" : "membro"}</span></button></li>)}</ul>
    </aside>
    <main className="gp-main">
      {open ? <GroupView id={open} onBack={() => { setOpen(null); void load(); }} onLeft={() => { setOpen(null); void load(); }} />
        : <div className="gp-welcome"><div className="gp-welcome-ic" aria-hidden="true">📚</div><b>Scegli un gruppo</b><p>Chat, vocabolario comune e membri compaiono qui. Ogni gruppo è privato e anonimo.</p></div>}
    </main>
  </div>;
}
