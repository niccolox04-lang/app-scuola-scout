import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { go, Link, useApp, useData, Async, useDialog } from "./kit";
import { PROPOSAL_STATUS_LABEL } from "../domain/labels";

/* ============ Preferenze di aspetto (solo su questo dispositivo) ============ */
export type Prefs = { theme: "auto" | "dark" | "light"; large: boolean };
const KEY = "cav-pulse:prefs";
const load = (): Prefs => {
  try { return { theme: "dark", large: false, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { theme: "dark", large: false }; }
};
export function applyPrefs(p: Prefs) {
  const dark = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)").matches : true;
  const t = p.theme === "auto" ? (dark ? "dark" : "light") : p.theme;
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.size = p.large ? "large" : "normal";
}
if (typeof document !== "undefined") applyPrefs(load());

export function usePrefs() {
  const [prefs, set] = useState<Prefs>(load);
  const update = useCallback((n: Partial<Prefs>) => {
    set((cur) => { const next = { ...cur, ...n }; try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignora */ } applyPrefs(next); return next; });
  }, []);
  return [prefs, update] as const;
}

export function AppearanceControls() {
  const [prefs, update] = usePrefs();
  const opts: [Prefs["theme"], string][] = [["auto", "Auto"], ["dark", "Scuro"], ["light", "Chiaro"]];
  return (
    <div className="prefs" role="group" aria-label="Aspetto">
      <div className="seg" role="group" aria-label="Tema">{opts.map(([v, l]) => <button key={v} aria-pressed={prefs.theme === v} onClick={() => update({ theme: v })}>{l}</button>)}</div>
      <div className="seg" role="group" aria-label="Dimensione del testo"><button aria-pressed={!prefs.large} onClick={() => update({ large: false })}>Testo normale</button><button aria-pressed={prefs.large} onClick={() => update({ large: true })}>Testo grande</button></div>
    </div>
  );
}

/* ============ Effetto luce che segue il cursore sulle superfici ============ */
export function useSpotlight() {
  useEffect(() => {
    const on = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.(".item, .stat") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", on, { passive: true });
    return () => document.removeEventListener("pointermove", on);
  }, []);
}

/* ============ Numeri animati (nessuna animazione se si preferisce meno movimento) ============ */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || /jsdom/i.test(navigator.userAgent) || typeof requestAnimationFrame !== "function") { el.textContent = String(value); return; }
    const t0 = performance.now(); let id = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 800); el.textContent = String(Math.round(value * (1 - (1 - k) ** 3))); if (k < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <span ref={ref}>{value}</span>;
}

/* ============ Ricerca rapida (Ctrl/⌘ + K) ============ */
type Hit = { key: string; label: string; hint: string; to: string; group: string };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function usePalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);
  return [open, setOpen] as const;
}

export function SearchButton({ onOpen }: { onOpen: () => void }) {
  const mac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
  return <button className="search-btn" onClick={onOpen} aria-label="Ricerca rapida in CAV-Pulse"><span aria-hidden>⌕</span>Cerca<span className="kbd" aria-hidden>{mac ? "⌘" : "Ctrl"} K</span></button>;
}

export function Palette({ nav, onClose }: { nav: { to: string; label: string }[]; onClose: () => void }) {
  const { api, me } = useApp();
  const [q, setQ] = useState(""); const [i, setI] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const data = useData(async () => {
    const [g, p, n] = await Promise.all([api.listGroups(), api.listProposals(), api.listInitiatives()]);
    return { g, p, n };
  }, []);
  const dlgRef = useRef<HTMLDivElement>(null);
  useDialog(dlgRef, onClose, "input");
  const all = useMemo<Hit[]>(() => {
    const hits: Hit[] = nav.map((x) => ({ key: "n" + x.to, label: x.label, hint: "Pagina", to: x.to, group: "Vai a" }));
    if (me.role === "studente") hits.push({ key: "a1", label: "Segnala un problema", hint: "Azione", to: "/segnalazioni/nuova", group: "Azioni" }, { key: "a2", label: "Scrivi una proposta", hint: "Azione", to: "/proposte/nuova", group: "Azioni" });
    if (data.data) {
      for (const g of data.data.g) hits.push({ key: "g" + g.id, label: g.title, hint: "Problema", to: `/problemi/${g.id}`, group: "Problemi" });
      for (const p of data.data.p) hits.push({ key: "p" + p.id, label: p.title, hint: PROPOSAL_STATUS_LABEL[p.status] ?? "Proposta", to: `/proposte/${p.id}`, group: "Proposte" });
      for (const n of data.data.n) hits.push({ key: "i" + n.id, label: n.title, hint: "Iniziativa", to: `/iniziative/${n.id}`, group: "Iniziative" });
    }
    return hits;
  }, [nav, me.role, data.data]);
  const results = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return all.filter((h) => h.group === "Vai a" || h.group === "Azioni").slice(0, 10);
    return all.map((h) => { const t = norm(h.label); return { h, s: words.every((w) => t.includes(w)) ? (t.startsWith(words[0]) ? 2 : 1) : 0 }; }).filter((x) => x.s).sort((a, b) => b.s - a.s).slice(0, 12).map((x) => x.h);
  }, [q, all]);
  useEffect(() => setI(0), [q]);
  const pick = (h?: Hit) => { if (!h) return; onClose(); go(h.to); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(results.length - 1, x + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(results[i]); }
  };
  let last = "";
  return (
    <div className="palette-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Ricerca rapida" onKeyDown={onKey} ref={dlgRef}>
        <input ref={inputRef} role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={results[i] ? "pal-" + results[i].key : undefined} aria-label="Cerca problemi, proposte, iniziative e pagine" placeholder="Cerca nel sito…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        <ul id="pal-list" role="listbox" aria-label="Risultati">
          {results.map((h, k) => { const head = h.group !== last ? (last = h.group, <li key={"h" + h.group} role="presentation" className="grp" style={{ cursor: "default" }}>{h.group}</li>) : null; return [head, <li key={h.key} id={"pal-" + h.key} role="option" aria-selected={k === i} onMouseMove={() => setI(k)} onClick={() => pick(h)}>{h.label}<small>{h.hint}</small></li>]; })}
          {!results.length && <li role="presentation" style={{ cursor: "default" }}>{data.loading ? "Carico…" : "Nessun risultato. Prova con altre parole."}</li>}
        </ul>
        <div className="foot" aria-hidden><span><span className="kbd">↑</span> <span className="kbd">↓</span> scegli</span><span><span className="kbd">Invio</span> apri</span><span><span className="kbd">Esc</span> chiudi</span></div>
      </div>
    </div>
  );
}

/* ============ Novità (aggiornamenti e risultati pubblici + stato delle mie proposte) ============ */
export function Bell() {
  const { api, me } = useApp();
  const [open, setOpen] = useState(false);
  const seenKey = `cav-pulse:seen:${me.id}`;
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(seenKey) ?? ""; } catch { return ""; } });
  const ups = useData(() => api.listUpdates(), []);
  const mine = useData(async () => (me.role === "studente" ? api.myProposals() : []), [me.id]);
  const wrap = useRef<HTMLDivElement>(null);
  const newest = ups.data?.[0]?.date ?? "";
  const unread = !!newest && newest > seen;
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const toggle = () => { setOpen((o) => !o); if (newest) { setSeen(newest); try { localStorage.setItem(seenKey, newest); } catch { /* ignora */ } } };
  return (
    <div className="bell-wrap" ref={wrap}>
      <button className="search-btn bell" aria-expanded={open} aria-controls="bell-pop" onClick={toggle}><span aria-hidden>🔔</span>Novità{unread && <><i className="dot" aria-hidden /><span className="sr"> (ci sono novità)</span></>}</button>
      {open && (
        <div id="bell-pop" className="pop" role="region" aria-label="Novità">
          <h3>Dalle iniziative</h3>
          <Async s={ups}>{(l) => l.length ? <>{l.slice(0, 4).map((u) => <div className="row2" key={u.id}><b>{u.title}</b><small><Link to={`/proposte/${u.proposalId}`} onClick={() => setOpen(false)}>{u.proposalTitle}</Link></small></div>)}</> : <small>Ancora nessun aggiornamento.</small>}</Async>
          {me.role === "studente" && mine.data && mine.data.length > 0 && <>
            <h3 style={{ marginTop: 12 }}>Le tue proposte</h3>
            {mine.data.slice(0, 4).map((p) => <div className="row2" key={p.id}><b>{p.title}</b><small>{PROPOSAL_STATUS_LABEL[p.status]}{p.moderation === "in_revisione" ? " · in moderazione" : ""}</small></div>)}
          </>}
        </div>
      )}
    </div>
  );
}

/* ============ Primo accesso: come funziona (chiudibile, ricordato su questo dispositivo) ============ */
export function Welcome({ children }: { children?: ReactNode }) {
  const { me } = useApp();
  const key = `cav-pulse:welcome:${me.id}`;
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
  if (hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(key, "1"); } catch { /* ignora */ } };
  return (
    <section className="panel welcome" aria-label="Come funziona">
      <div><h2 style={{ fontSize: "1.1rem" }}>Prima volta qui?</h2><p style={{ margin: 0 }}>{children ?? "Segnala una situazione (mai una persona), la moderazione la controlla, più segnalazioni diventano un problema riconosciuto, da cui nascono proposte e iniziative. Premi Ctrl/⌘ + K per cercare ovunque."}</p></div>
      <button className="btn ghost small" onClick={close}>Ho capito</button>
    </section>
  );
}

/* ============ Il tuo percorso (solo per chi è studente; visibile solo a te) ============ */
export function MyImpact() {
  const { api } = useApp();
  const r = useData(() => api.myReports(), []); const p = useData(() => api.myProposals(), []);
  if (!r.data || !p.data) return null;
  const pending = r.data.filter((x) => x.status === "in_revisione").length;
  const live = p.data.filter((x) => x.status !== "bozza" && x.status !== "archiviata").length;
  return (
    <section className="panel" aria-label="Il tuo percorso">
      <h3>Il tuo percorso</h3>
      <div className="impact"><div><b><CountUp value={r.data.length} /></b><span>segnalazioni</span></div><div><b><CountUp value={live} /></b><span>proposte attive</span></div><div><b><CountUp value={pending} /></b><span>in revisione</span></div></div>
      <small>Lo vedi solo tu. <Link to="/mie">Apri le tue attività</Link></small>
    </section>
  );
}

/* ============ Menu per schermi piccoli: tutto ciò che nella barra laterale non c'è ============ */
export function MobileMenu({ nav, onClose, onSignOut }: { nav: { to: string; label: string; ic: string }[]; onClose: () => void; onSignOut: () => void }) {
  const { me } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose, "a,button");
  return (
    <div className="palette-ov menu-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu" ref={ref}>
        <div className="row between"><b style={{ fontFamily: "var(--display)", fontSize: "1.1rem" }}>{me.alias}</b><button className="btn ghost small" onClick={onClose}>Chiudi</button></div>
        <nav aria-label="Altre pagine" className="sheet-nav">{nav.map((n) => <Link key={n.to} to={n.to} onClick={onClose}><span aria-hidden>{n.ic}</span>{n.label}</Link>)}
          <Link to="/account" onClick={onClose}><span aria-hidden>🔑</span>Account e sicurezza</Link></nav>
        <Bell />
        <AppearanceControls />
        <button className="btn ghost" style={{ width: "100%", marginTop: 12 }} onClick={onSignOut}>Esci</button>
      </div>
    </div>
  );
}
