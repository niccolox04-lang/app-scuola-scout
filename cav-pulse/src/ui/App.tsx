import { useCallback, useEffect, useMemo, useState } from "react";
import type { PulseApi } from "../api";
import { ROLE_LABEL } from "../domain/labels";
import { isStaff } from "../domain/permissions";
import { Ctx, go, Link, useRoute, usePageTitle, type Me } from "./kit";
import * as P from "./pages";
import { AdminPage } from "./admin";
import { AuthFlow } from "./auth";
import { AccountPage } from "./account";
import { LegalRouter, LEGAL_PAGES } from "./legal";
import { AppearanceControls, Bell, MobileMenu, Palette, SearchButton, useSpotlight, usePalette } from "./extras";

type Toast = { id: number; m: string; kind: "ok" | "err" };

const NAV: { to: string; label: string; ic: string; group?: string }[] = [
  { to: "/", label: "Panoramica", ic: "◉" },
  { to: "/problemi", label: "Problemi", ic: "◍" },
  { to: "/proposte", label: "Proposte", ic: "✦" },
  { to: "/iniziative", label: "Iniziative", ic: "➜" },
  { to: "/risultati", label: "Risultati", ic: "✔" },
  { to: "/mie", label: "Le mie attività", ic: "☺" },
  { to: "/info", label: "Regole e privacy", ic: "ⓘ" },
];

export function App({ api }: { api: PulseApi }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const { path, query } = useRoute();
  const [palette, setPalette] = usePalette();
  const [menu, setMenu] = useState(false);
  useSpotlight();
  usePageTitle(path);

  const refreshMe = useCallback(() => { api.me().then(setMe).catch(() => setMe(null)); }, [api]);
  useEffect(refreshMe, [refreshMe]);
  const toast = useCallback((m: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, m, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  // Se la sessione scade durante l'uso si torna all'accesso.
  const bump = useCallback(() => { setTick((t) => t + 1); refreshMe(); }, [refreshMe]);
  const ctx = useMemo(() => (me ? { api, me, refreshMe, toast, bump, tick } : null), [api, me, refreshMe, toast, bump, tick]);

  useEffect(() => { window.scrollTo(0, 0); document.getElementById("main")?.focus({ preventScroll: true }); }, [path]);

  if (me === undefined) return <div className="login"><div className="skeletons"><div className="skeleton" /></div></div>;
  if (!me || !ctx) return <><AuthFlow api={api} onDone={refreshMe} toast={toast} path={path} /><Toasts list={toasts} /></>;

  const staff = isStaff(me.role);
  const nav = staff ? [...NAV.slice(0, 5), { to: "/gestione", label: "Gestione", ic: "⚙" }, ...NAV.slice(5)] : NAV;
  const active = (to: string) => (to === "/" ? path === "/" : path === to || path.startsWith(to + "/"));
  const parts = path.split("/").filter(Boolean);

  let page;
  if (!parts.length) page = <P.Dashboard />;
  else if (parts[0] === "problemi") page = parts[1] ? <P.GroupPage id={parts[1]} /> : <P.Problems />;
  else if (parts[0] === "segnalazioni") page = parts[1] === "nuova" ? <P.NewReport /> : <P.ReportPage id={parts[1]} />;
  else if (parts[0] === "proposte") page = parts[1] === "nuova" ? <P.NewProposal groupId={query.get("problema")} reportId={query.get("segnalazione")} /> : parts[1] ? <P.ProposalPage id={parts[1]} /> : <P.Proposals />;
  else if (parts[0] === "iniziative") page = parts[1] ? <P.InitiativePage id={parts[1]} /> : <P.Initiatives />;
  else if (parts[0] === "risultati") page = <P.Results />;
  else if (parts[0] === "mie") page = <P.Mine />;
  else if (parts[0] === "info") page = <P.Info />;
  else if (parts[0] === "account") page = <AccountPage />;
  else if (parts[0] === "legale" || parts[0] === "sicurezza") page = <LegalRouter part={parts[0] === "sicurezza" ? "sicurezza" : parts[1] ?? "privacy"} />;
  else if (parts[0] === "gestione") page = staff ? <AdminPage /> : <P.NotAllowed />;
  else page = <P.NotFound />;

  return (
    <Ctx.Provider value={ctx}>
      <a className="skip" href="#main">Vai al contenuto</a>
      <div className="shell">
        <aside className="side">
          <Link to="/" className="brand"><span className="beat" aria-hidden>♥</span><span>CAV-Pulse<small>Liceo Cavour · CAV Suite</small></span></Link>
          <SearchButton onOpen={() => setPalette(true)} />
          <nav className="nav" aria-label="Principale">
            {nav.map((n) => <Link key={n.to} to={n.to} aria-current={active(n.to) ? "page" : undefined}><span aria-hidden>{n.ic}</span>{n.label}</Link>)}
          </nav>
          <Bell />
          <div className="me">
            <b>{me.alias}</b><span>{ROLE_LABEL[me.role]}</span>
            <AppearanceControls />
            <div className="row" style={{ marginTop: 8 }}><Link to="/account" className="btn ghost small">Account e sicurezza</Link></div>
            <div className="row" style={{ marginTop: 8 }}><button className="btn ghost small" onClick={async () => { await api.signOut(); refreshMe(); go("/"); }}>Esci</button></div>
          </div>
        </aside>
        <div className="main">
          <div className="demo-banner" role="note">AMBIENTE DIMOSTRATIVO · dati inventati · accesso simulato, non sicuro · nessuna risposta è della scuola</div>
          <div className="topbar"><Link to="/" className="brand" style={{ padding: 0 }}><span className="beat" aria-hidden>♥</span>CAV-Pulse</Link><span className="row"><button className="btn ghost small" onClick={() => setPalette(true)} aria-label="Ricerca rapida"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></svg></button><button className="btn ghost small" onClick={() => setMenu(true)} aria-haspopup="dialog">☰ Menu</button></span></div>
          <main id="main" tabIndex={-1} className="page" key={path} style={{ outline: "none" }}>{page}</main>
          <footer className="authfoot">{LEGAL_PAGES.map((l) => <Link key={l.to} to={l.to}>{l.label}</Link>)}</footer>
        </div>
      </div>
      <nav className="mobile-nav" aria-label="Principale (mobile)">
        {nav.filter((n) => ["/", "/problemi", "/proposte", "/iniziative"].includes(n.to)).map((n) => <Link key={n.to} to={n.to} aria-current={active(n.to) ? "page" : undefined}><span className="ic" aria-hidden>{n.ic}</span>{n.label.replace("Panoramica", "Home")}</Link>)}
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog"><span className="ic" aria-hidden>☰</span>Altro</button>
      </nav>
      {menu && <MobileMenu nav={nav.filter((n) => !["/", "/problemi", "/proposte", "/iniziative"].includes(n.to))} onClose={() => setMenu(false)} onSignOut={async () => { setMenu(false); await api.signOut(); refreshMe(); go("/accedi"); }} />}
      {palette && <Palette nav={nav} onClose={() => setPalette(false)} />}
      <Toasts list={toasts} />
    </Ctx.Provider>
  );
}

function Toasts({ list }: { list: Toast[] }) {
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.m}</div>)}</div>;
}
