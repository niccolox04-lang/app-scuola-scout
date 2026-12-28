import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { PulseApi } from "../api";
import { userMessage } from "../domain/errors";
import { CATEGORY_LABEL, SEDE_LABEL, TOPICS } from "../domain/labels";
import { CATEGORIES, SEDI, type Role } from "../domain/types";

export type Me = { id: string; alias: string; role: Role; sede: string; suspendedUntil: string | null };
export interface AppCtx { api: PulseApi; me: Me; refreshMe: () => void; toast: (m: string, kind?: "ok" | "err") => void; bump: () => void; tick: number }
export const userMessageOf = userMessage;
export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

/* ---------- Router a hash ---------- */
export function useRoute() {
  const get = () => (location.hash.replace(/^#/, "") || "/").split("?");
  const [[path, qs], set] = useState(get);
  useEffect(() => { const f = () => set(get()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return { path, query: new URLSearchParams(qs ?? "") };
}
export const go = (p: string) => { location.hash = p; };
export function Link({ to, children, className, ...r }: { to: string; children: ReactNode; className?: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={`#${to}`} className={className} {...r}>{children}</a>;
}

/** Il titolo della scheda segue il titolo principale (h1) della pagina mostrata: ogni schermata ha un titolo diverso (WCAG 2.4.2). */
export function usePageTitle(key: string) {
  useEffect(() => {
    const apply = () => { const t = document.querySelector("main h1")?.textContent?.trim(); document.title = t ? `${t} · CAV-Pulse` : "CAV-Pulse"; };
    apply();
    if (typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(apply);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [key]);
}

/* ---------- Caricamento dati ---------- */
export function useData<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const { tick } = useApp();
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    let live = true;
    set((s) => ({ ...s, loading: true, error: undefined }));
    ref.current().then((data) => live && set({ data, loading: false }), (e) => live && set({ error: userMessage(e), loading: false }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);
  return state;
}

export function Async<T>({ s, children }: { s: { data?: T; error?: string; loading: boolean }; children: (d: T) => ReactNode }) {
  if (s.loading && s.data === undefined) return <div className="skeletons" aria-busy="true" aria-label="Caricamento"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>;
  if (s.error) return <div className="alert err" role="alert">{s.error}</div>;
  if (s.data === undefined) return null;
  return <>{children(s.data)}</>;
}

export function Empty({ title, children, action, page }: { title: string; children?: ReactNode; action?: ReactNode; /** true quando è l'unico contenuto della pagina: il titolo diventa l'h1 */ page?: boolean }) {
  return <div className="empty">{page ? <h1>{title}</h1> : <b>{title}</b>}<p>{children}</p>{action}</div>;
}

/* ---------- Azioni con conferma e gestione errori ---------- */
export function useAction() {
  const { toast, bump } = useApp();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const run = useCallback(async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(true); setErrors({});
    try { const r = await fn(); if (ok) toast(ok); bump(); return r; }
    catch (e) { setErrors((e as { fields?: Record<string, string> }).fields ?? {}); toast(userMessage(e), "err"); }
    finally { setBusy(false); }
  }, [toast, bump]);
  return { run, busy, errors };
}

/* ---------- Elementi visivi ---------- */
export const Pill = ({ children, tone = "" }: { children: ReactNode; tone?: string }) => <span className={`pill ${tone}`}>{children}</span>;
export const Demo = () => <span className="pill demo" title="Dato dimostrativo, interamente inventato">dimostrativo</span>;

export function Field({ label, error, hint, children, id }: { label: string; error?: string; hint?: string; children: ReactNode; id: string }) {
  return (
    <div className={`field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <div className="hint" id={`${id}-h`}>{hint}</div>}
      {error && <div className="error" id={`${id}-e`} role="alert">{error}</div>}
    </div>
  );
}

export function Counter({ value, max }: { value: string; max: number }) {
  return <span className={`counter ${value.length > max ? "over" : ""}`}>{value.length}/{max}</span>;
}

export function Filters({ value, onChange, withStatus }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void; withStatus?: [string, string][] }) {
  const set = (k: string, v: string) => onChange({ ...value, [k]: v, ...(k === "category" ? { topic: "" } : {}) });
  const topics = value.category ? TOPICS[value.category as keyof typeof TOPICS] : [...new Set(Object.values(TOPICS).flat())];
  return (
    <form className="filters" role="search" aria-label="Filtri" onSubmit={(e) => e.preventDefault()}>
      <input aria-label="Cerca" placeholder="Cerca per parola…" value={value.text ?? ""} onChange={(e) => set("text", e.target.value)} maxLength={80} />
      <select aria-label="Categoria" value={value.category ?? ""} onChange={(e) => set("category", e.target.value)}><option value="">Ogni categoria</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select>
      <select aria-label="Sede" value={value.sede ?? ""} onChange={(e) => set("sede", e.target.value)}><option value="">Ogni sede</option>{SEDI.map((c) => <option key={c} value={c}>{SEDE_LABEL[c]}</option>)}</select>
      <select aria-label="Argomento" value={value.topic ?? ""} onChange={(e) => set("topic", e.target.value)}><option value="">Ogni argomento</option>{topics.map((t) => <option key={t}>{t}</option>)}</select>
      {withStatus && <select aria-label="Stato" value={value.status ?? ""} onChange={(e) => set("status", e.target.value)}><option value="">Ogni stato</option>{withStatus.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
      {Object.values(value).some(Boolean) && <button type="button" className="btn ghost small" onClick={() => onChange({})}>Azzera</button>}
    </form>
  );
}
export const cleanFilters = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v));

/** Finestre di dialogo accessibili: focus dentro la finestra, Tab che non esce, Esc chiude, il focus torna a chi l'ha aperta. */
export function useDialog(ref: React.RefObject<HTMLElement | null>, onClose: () => void, firstSelector = "textarea,input,button") {
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>(firstSelector)?.focus();
    const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !ref.current.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !ref.current.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", k);
    const lock = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = lock; prev?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function Confirm({ title, children, onClose, onConfirm, label = "Conferma", minReason = 0, danger }: {
  title: string; children?: ReactNode; onClose: () => void; onConfirm: (reason: string) => void; label?: string; minReason?: number; danger?: boolean;
}) {
  const [reason, setReason] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose, "textarea,button");
  return (
    <div className="modal-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true" aria-labelledby="dlg-t" ref={ref}>
        <h3 id="dlg-t">{title}</h3>
        {children}
        {minReason > 0 && <Field id="dlg-r" label="Motivazione (obbligatoria, visibile nel registro)"><textarea id="dlg-r" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        <div className="row end">
          <button className="btn ghost" onClick={onClose}>Annulla</button>
          <button className={`btn ${danger ? "pink" : ""}`} disabled={reason.trim().length < minReason} onClick={() => onConfirm(reason)}>{label}</button>
        </div>
      </div>
    </div>
  );
}
