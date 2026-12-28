// Ripetizioni al Cavour: elenco tutor, chat anonime (solo alias), profilo da tutor, regole e segnalazioni.
import { useEffect, useRef, useState } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";
import { DOCS } from "./legal/docs";
import { LEGAL_VERSION, LEGAL_URL } from "./legal/config";
import { LegalLinks } from "./Legal";
import SubTabs from "./ui/SubTabs";
import { toast } from "./ui/fx";

type Tut = { alias: string; subjects: string[]; levels: string[]; bio: string; price_info: string | null; mode: string; is_new: boolean };
type Chat = { conversation_id: string; am_tutor: boolean; other_alias: string; status: string; last_message_at: string; my_contact_ok: boolean; other_contact_ok: boolean };
type Msg = { id: number; created_at: string; body: string; mine: boolean };
type Mine = { alias: string; subjects: string[]; levels: string[]; bio: string; price_info: string | null; mode: string; available: boolean; status: "pending" | "approved" | "suspended" | "rejected" };

const ERR: [RegExp, string][] = [
  [/tutor_not_available/, "Questo tutor non è disponibile in questo momento."],
  [/own_profile/, "Non puoi scrivere al tuo stesso profilo."],
  [/contact_info_not_allowed/, "Per la sicurezza non puoi condividere contatti (email, telefono, link, social) finché entrambi non acconsentite con l'apposito pulsante."],
  [/rate_limited/, "Stai scrivendo troppo in fretta: aspetta un attimo."],
  [/not_allowed|not_member/, "Non puoi fare questa operazione su questa chat."],
  [/duplicate key|23505/, "Questo alias è già in uso: scegline un altro."],
];
const friendly = (e: unknown) => { const m = String((e as { message?: string })?.message ?? ""); return ERR.find(([r]) => r.test(m))?.[1] ?? "Operazione non riuscita. Riprova."; };
const when = (d: string) => new Date(d).toLocaleString("it", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS_TXT: Record<Mine["status"], [string, string]> = {
  pending: ["In attesa di approvazione", "#d99a1e"], approved: ["Approvato: visibile agli studenti", "#2fa56f"],
  suspended: ["Sospeso", "#8a8aa3"], rejected: ["Non approvato", "#c0475b"],
};

function RulesGate({ uid, onDone }: { uid: string; onDone: () => void }) {
  const [ack, setAck] = useState(false), [busy, setBusy] = useState(false);
  const accept = async () => {
    setBusy(true);
    const sb = await getSupabase();
    const { error } = await sb.from("classics_consensi").upsert({ user_id: uid, doc: "regole_ripetizioni", version: LEGAL_VERSION, age_confirmed: true }, { onConflict: "user_id,doc,version", ignoreDuplicates: true });
    setBusy(false);
    if (error) { toast("Non riesco a registrare l'accettazione", "err"); return; }
    try { localStorage.setItem(`cav-cons-rep:${uid}`, "1"); } catch { /* */ }
    onDone();
  };
  return <section className="tut-gate">
    <div className="tut-gate-icon" aria-hidden="true">🤝</div>
    <h2>Prima di entrare</h2>
    <p>Le Regole tutelano te e gli altri. Leggile fino in fondo.</p>
    <div className="tut-rules" tabIndex={0} aria-label="Regole">{DOCS.regole.sections.map(([h, b]) => <div key={h}><b>{h}</b>{b.split("\n").map((l, i) => <p key={i}>{l}</p>)}</div>)}</div>
    <label className="tut-check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>Ho letto e accetto le Regole, i <a href={LEGAL_URL.termini} target="_blank" rel="noreferrer">Termini</a> e l'<a href={LEGAL_URL.privacy} target="_blank" rel="noreferrer">Informativa</a>.</span></label>
    <button className="tut-cta big" disabled={!ack || busy} onClick={accept}>{busy ? "…" : "Accetto ed entro"}</button>
  </section>;
}

function Trova({ onStart }: { onStart: (alias: string, subject: string) => void }) {
  const [subj, setSubj] = useState(""), [list, setList] = useState<Tut[] | null>(null);
  useEffect(() => {
    let dead = false; setList(null);
    (async () => { const sb = await getSupabase(); const r = await sb.rpc("list_tutors", { p_subject: subj || null }); if (!dead) setList(r.error ? [] : (r.data as Tut[]) ?? []); })();
    return () => { dead = true; };
  }, [subj]);
  const fresh = (list ?? []).filter((t) => t.is_new).length;
  return <div className="tut-stack">
    {fresh > 0 && <div className="tut-banner"><b>✨ {fresh === 1 ? "Un nuovo tutor" : `${fresh} nuovi tutor`} disponibil{fresh === 1 ? "e" : "i"}.</b> Scrivi a uno di loro e fissate la prima ripetizione.</div>}
    <div className="tut-chips" role="group" aria-label="Materia">
      {[["", "Tutti"], ["latino", "Latino"], ["greco", "Greco"]].map(([k, l]) => <button key={k} aria-pressed={subj === k} onClick={() => setSubj(k)}>{l}</button>)}
    </div>
    {list === null && <div className="tut-skel" aria-label="Caricamento" />}
    {list !== null && list.length === 0 && <div className="tut-empty">
      <div className="tut-empty-ic" aria-hidden="true">🎓</div>
      <b>Nessun tutor disponibile per ora</b>
      <p>Sei bravo in {subj ? subj : "latino o greco"}? Diventa tu il tutor: basta compilare il profilo e aspettare l'approvazione.</p>
    </div>}
    {list?.map((t) => <article key={t.alias} className="tut-card">
      <header><div className="tut-av" aria-hidden="true">{t.alias[0]?.toUpperCase()}</div>
        <div className="tut-who"><b>{t.alias}</b>{t.is_new && <span className="tut-new">nuovo</span>}<small>{t.levels.length ? t.levels.join(" · ") : "tutti i livelli"}</small></div></header>
      <div className="tut-tags">{t.subjects.map((x) => <span key={x} className="tag-subj">{x}</span>)}<span className="tag">{t.mode}</span>{t.price_info && <span className="tag">{t.price_info}</span>}</div>
      <p>{t.bio}</p>
      <button className="tut-cta" onClick={() => onStart(t.alias, t.subjects[0] ?? "")}>Scrivigli in anonimo</button>
    </article>)}
  </div>;
}

function Chats({ chats, onOpen }: { chats: Chat[] | null; onOpen: (id: string) => void }) {
  if (chats === null) return <div className="tut-skel" aria-label="Caricamento" />;
  if (!chats.length) return <div className="tut-empty"><div className="tut-empty-ic" aria-hidden="true">💬</div><b>Nessuna conversazione</b><p>Trova un tutor e scrivigli: la chat resta anonima.</p></div>;
  return <div className="tut-stack">{chats.map((c) => <button key={c.conversation_id} className="tut-chatrow" onClick={() => onOpen(c.conversation_id)}>
    <span className="tut-av" aria-hidden="true">{c.other_alias[0]?.toUpperCase()}</span>
    <span className="tut-who"><b>{c.other_alias}</b><small>{c.am_tutor ? "Studente" : "Tutor"} · {when(c.last_message_at)}</small></span>
    {c.status === "closed" ? <span className="tag">chiusa</span> : c.my_contact_ok && c.other_contact_ok ? <span className="tag ok">contatti condivisi</span> : null}
  </button>)}</div>;
}

function ChatView({ c, onBack, onChanged, prefill }: { c: Chat; onBack: () => void; onChanged: () => void; prefill: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]), [txt, setTxt] = useState(prefill), [busy, setBusy] = useState(false), [err, setErr] = useState(""), end = useRef<HTMLDivElement>(null), lastId = useRef(0);
  const poll = async () => {
    try {
      const sb = await getSupabase(); const r = await sb.rpc("chat_messages", { p_conv: c.conversation_id, p_after: lastId.current });
      if (r.error || !r.data) return;
      const rows = r.data as Msg[];
      if (rows.length) { lastId.current = rows[rows.length - 1].id; setMsgs((m) => [...m, ...rows]); }
    } catch { /* riprova al prossimo giro */ }
  };
  useEffect(() => {
    void poll();
    const t = setInterval(() => { if (document.visibilityState === "visible") void poll(); }, 4000);
    return () => clearInterval(t);
  }, [c.conversation_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [msgs.length]);
  const send = async () => {
    const body = txt.trim(); if (!body || busy) return;
    setBusy(true); setErr("");
    const sb = await getSupabase(); const r = await sb.rpc("send_message", { p_conv: c.conversation_id, p_body: body });
    setBusy(false);
    if (r.error) { setErr(friendly(r.error)); return; }
    setTxt(""); void poll();
  };
  const toggleContacts = async () => {
    const sb = await getSupabase(); const r = await sb.rpc("set_contact_ok", { p_conv: c.conversation_id, p_ok: !c.my_contact_ok });
    if (r.error) toast(friendly(r.error), "err"); else onChanged();
  };
  const close = async () => { if (!confirm("Chiudere la conversazione? Nessuno potrà più scrivere.")) return; const sb = await getSupabase(); await sb.rpc("close_chat", { p_conv: c.conversation_id }); onChanged(); onBack(); };
  const report = async () => {
    const reason = prompt("Descrivi il problema (3–500 caratteri). Sarà letto dal gestore."); if (!reason || reason.trim().length < 3) return;
    const sb = await getSupabase(); const r = await sb.rpc("report_chat", { p_conv: c.conversation_id, p_reason: reason.trim() });
    toast(r.error ? "Segnalazione non inviata" : "Segnalazione inviata, grazie", r.error ? "err" : "ok");
  };
  const closed = c.status === "closed";
  return <section className="tut-chat">
    <header className="tut-chat-head">
      <button className="tut-back" onClick={onBack} aria-label="Indietro">←</button>
      <span className="tut-av" aria-hidden="true">{c.other_alias[0]?.toUpperCase()}</span>
      <div className="tut-who"><b>{c.other_alias}</b><small>{c.am_tutor ? "Studente anonimo" : "Tutor"}</small></div>
      <div className="tut-chat-acts"><button onClick={report}>Segnala</button>{!closed && <button onClick={close}>Chiudi</button>}</div>
    </header>
    <div className="tut-privacy">
      <span>🔒 Chat anonima: vedi solo l'alias, mai nome, email o indirizzo.</span>
      <button onClick={toggleContacts} className={c.my_contact_ok ? "on" : ""}>{c.my_contact_ok ? (c.other_contact_ok ? "Contatti condivisi" : "Hai acconsentito · in attesa") : "Condividi contatti"}</button>
    </div>
    <div className="tut-msgs" aria-live="polite">
      {msgs.length === 0 && <p className="tut-hint">Nessun messaggio ancora. Presentati in poche parole, senza dati personali.</p>}
      {msgs.map((m) => <div key={m.id} className={`tut-bub ${m.mine ? "me" : "them"}`}><span>{m.body}</span><time>{new Date(m.created_at).toLocaleTimeString("it", { hour: "2-digit", minute: "2-digit" })}</time></div>)}
      <div ref={end} />
    </div>
    {closed ? <p className="tut-hint">Conversazione chiusa.</p> : <div className="tut-compose">
      <textarea value={txt} rows={1} maxLength={1000} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Scrivi un messaggio…" aria-label="Messaggio" />
      <button className="tut-send" disabled={busy || !txt.trim()} onClick={send} aria-label="Invia">➤</button></div>}
    {err && <p role="alert" className="tut-err">{err}</p>}
  </section>;
}

function Profilo({ uid }: { uid: string }) {
  const [mine, setMine] = useState<Mine | null | "loading">("loading"), [f, setF] = useState({ alias: "", subjects: [] as string[], levels: [] as string[], mode: "entrambi", price_info: "", bio: "", available: true, ok: false }), [msg, setMsg] = useState("");
  const load = async () => {
    const sb = await getSupabase(); const r = await sb.from("classics_tutor").select("alias,subjects,levels,bio,price_info,mode,available,status").eq("user_id", uid).maybeSingle();
    const m = (r.data as Mine | null) ?? null; setMine(m);
    if (m) setF({ alias: m.alias, subjects: m.subjects, levels: m.levels, mode: m.mode, price_info: m.price_info ?? "", bio: m.bio, available: m.available, ok: true });
  };
  useEffect(() => { void load(); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (k: "subjects" | "levels", v: string) => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const save = async () => {
    setMsg("");
    if (!f.ok) { setMsg("Conferma le dichiarazioni per continuare."); return; }
    const row = { alias: f.alias.trim(), subjects: f.subjects, levels: f.levels, bio: f.bio.trim(), price_info: f.price_info.trim() || null, mode: f.mode, available: f.available };
    const sb = await getSupabase();
    const r = mine ? await sb.from("classics_tutor").update(row).eq("user_id", uid) : await sb.from("classics_tutor").insert({ user_id: uid, ...row });
    if (r.error) { setMsg(friendly(r.error)); return; }
    toast("Profilo inviato: ti avviseremo quando sarà approvato", "ok"); void load();
  };
  const remove = async () => { if (!confirm("Eliminare il profilo da tutor?")) return; const sb = await getSupabase(); await sb.from("classics_tutor").delete().eq("user_id", uid); setMine(null); setF({ alias: "", subjects: [], levels: [], mode: "entrambi", price_info: "", bio: "", available: true, ok: false }); };
  if (mine === "loading") return <div className="tut-skel" aria-label="Caricamento" />;
  const st = mine ? STATUS_TXT[mine.status] : null;
  return <div className="tut-stack">
    <div className="tut-form-head"><h2>{mine ? "Il tuo profilo da tutor" : "Diventa tutor"}</h2>{st && <span className="tut-status" style={{ "--c": st[1] } as React.CSSProperties}>{st[0]}</span>}</div>
    <p className="tut-hint">Il profilo è anonimo: scegli un alias (non il tuo nome) e non scrivere contatti o dati personali. Ogni modifica a nome, descrizione o prezzo richiede una nuova approvazione.</p>
    <div className="tut-fieldset"><label>Alias<input value={f.alias} maxLength={24} onChange={(e) => setF({ ...f, alias: e.target.value })} placeholder="3–24 caratteri" /></label></div>
    <div className="tut-fieldset"><span>Materie</span><div className="tut-chips">{["latino", "greco"].map((x) => <button key={x} aria-pressed={f.subjects.includes(x)} onClick={() => toggle("subjects", x)}>{x}</button>)}</div></div>
    <div className="tut-fieldset"><span>Livelli</span><div className="tut-chips">{["ginnasio", "liceo"].map((x) => <button key={x} aria-pressed={f.levels.includes(x)} onClick={() => toggle("levels", x)}>{x}</button>)}</div></div>
    <div className="tut-grid2">
      <label>Modalità<select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="entrambi">Online e in presenza</option><option value="online">Solo online</option><option value="presenza">Solo in presenza</option></select></label>
      <label>Prezzo<input value={f.price_info} maxLength={60} onChange={(e) => setF({ ...f, price_info: e.target.value })} placeholder="es. 10 €/h, gratis" /></label>
    </div>
    <label>Presentazione<textarea value={f.bio} maxLength={400} rows={4} onChange={(e) => setF({ ...f, bio: e.target.value })} placeholder="Classe, cosa aiuti, come lavori (10–400 caratteri)" /></label>
    <label className="tut-check"><input type="checkbox" checked={f.available} onChange={(e) => setF({ ...f, available: e.target.checked })} /><span>Sono disponibile per nuove ripetizioni</span></label>
    <label className="tut-check"><input type="checkbox" checked={f.ok} onChange={(e) => setF({ ...f, ok: e.target.checked })} /><span>Dichiaro che le informazioni sono vere, che non pubblico contatti e che rispetto le Regole. Compensi e tasse sono una mia responsabilità.</span></label>
    {msg && <p role="alert" className="tut-err">{msg}</p>}
    <div className="tut-actions"><button className="tut-cta" disabled={f.alias.trim().length < 3 || f.subjects.length === 0 || f.bio.trim().length < 10} onClick={save}>{mine ? "Salva modifiche" : "Invia la candidatura"}</button>{mine && <button className="tut-ghost" onClick={remove}>Elimina profilo</button>}</div>
  </div>;
}

export default function Tutors({ go }: { go?: (t: string) => void }) {
  const [uid, setUid] = useState<string | null>(null), [rules, setRules] = useState<boolean | null>(null), [tab, setTab] = useState<"trova" | "chat" | "tutor">("trova");
  const [chats, setChats] = useState<Chat[] | null>(null), [open, setOpen] = useState<Chat | null>(null), [prefill, setPrefill] = useState("");
  const rk = (u: string) => `cav-cons-rep:${u}`;
  const loadChats = async () => { const sb = await getSupabase(); const r = await sb.rpc("my_chats"); setChats(r.error ? [] : (r.data as Chat[]) ?? []); };

  useEffect(() => { (async () => {
    if (!supabaseConfigured) { setRules(false); return; }
    const sb = await getSupabase(), u = (await sb.auth.getUser()).data.user?.id; if (!u) return;
    setUid(u);
    let ok = false; try { ok = localStorage.getItem(rk(u)) === "1"; } catch { /* */ }
    if (!ok) { const r = await sb.from("classics_consensi").select("doc").eq("user_id", u).eq("doc", "regole_ripetizioni").eq("version", LEGAL_VERSION); ok = !r.error && (r.data?.length ?? 0) > 0; }
    setRules(ok);
    if (ok) void loadChats();
  })(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!supabaseConfigured) return <section className="tut-empty"><b>Le ripetizioni richiedono un account.</b><p>Rientra da CAV Hub per usare la sezione.</p></section>;
  if (rules === null || (supabaseConfigured && !uid && rules !== false)) return <div className="tut-skel" aria-label="Caricamento" />;
  if (!uid) return <section className="tut-empty"><b>Rientra da CAV Hub per usare le ripetizioni.</b></section>;
  if (!rules) return <RulesGate uid={uid} onDone={() => { setRules(true); void loadChats(); }} />;

  const start = async (alias: string, subject: string) => {
    const sb = await getSupabase(); const r = await sb.rpc("start_chat", { p_alias: alias });
    if (r.error) { toast(friendly(r.error), "err"); return; }
    setPrefill(subject ? `Ciao! Cerco aiuto con il ${subject}: sei disponibile per una ripetizione?` : "Ciao! Sei disponibile per una ripetizione?");
    await loadChats();
    const c = (await sb.rpc("my_chats")).data as Chat[] | null;
    const found = c?.find((x) => x.other_alias.toLowerCase() === alias.toLowerCase() && !x.am_tutor) ?? null;
    if (found) { setOpen(found); setTab("chat"); }
  };

  if (open) return <ChatView c={open} prefill={prefill} onBack={() => setOpen(null)} onChanged={() => { void loadChats(); void getSupabase().then(async (sb) => { const r = await sb.rpc("my_chats"); const f = (r.data as Chat[] | null)?.find((x) => x.conversation_id === open.conversation_id); if (f) setOpen(f); }); }} />;

  return <div className="tut-page">
    <header className="tut-hero"><span className="tut-eyebrow">Ripetizioni al Cavour</span><p>Trova un tutor, scrivigli in anonimo, oppure diventa tu il tutor di qualcuno.</p></header>
    <SubTabs items={[["trova", "Trova"], ["chat", `Chat${chats?.length ? ` · ${chats.length}` : ""}`], ["tutor", "Sono tutor"]] as const} value={tab} onChange={(v) => { setTab(v); if (v === "chat") void loadChats(); }} />
    {tab === "trova" && <Trova onStart={start} />}
    {tab === "chat" && <Chats chats={chats} onOpen={(id) => { const c = chats?.find((x) => x.conversation_id === id); if (c) { setPrefill(""); setOpen(c); } }} />}
    {tab === "tutor" && <Profilo uid={uid} />}
    <footer className="tut-foot"><p>Progetto di studenti per studenti del Cavour, ad oggi non ufficiale della scuola. Chat anonima e moderata.</p><LegalLinks />{go && <button onClick={() => go("Home")}>Torna alla Home</button>}</footer>
  </div>;
}
