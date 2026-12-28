import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useStore, rank, today, openBot, type Lang, type State } from "./store";
import Landing from "./Landing";
import LangCards from "./LangCards";
import HomeCustomize from "./ui/HomeCustomize";
import FocusSheet, { FocusChip } from "./ui/FocusSheet";
import { focus as pomodoro, setOnDone } from "./ui/focus";
import ConsentGate from "./ui/ConsentGate";
import Notices from "./ui/Notices";
import RatingPrompt from "./RatingPrompt";
import AccountTools from "./AccountTools";
import ApiKeys from "./ui/ApiKeys";
import SubTabs from "./ui/SubTabs";
import { usePrefs } from "./ui/prefs";
import { supabaseConfigured } from "./storage/client";
import { BotLauncher } from "./Bot";
import HomeExtras from "./HomeExtras";
import Account, { AuthSheet, Avatar } from "./Account";
import { useSync } from "./storage/useSync";
import LoadingBar, { PageSkeleton } from "./ui/LoadingBar";
import Splash from "./ui/Splash";
import Overlay from "./ui/Overlay";
import Confetti from "./ui/Confetti";
import Toasts from "./ui/Toasts";
import Tutorial, { TOUR_KEY } from "./ui/Tutorial";
import { Mark, Wordmark, Icon } from "./ui/Logo";
import { Bar, CountUp, Ring } from "./ui/Bits";
import Palette, { type Cmd } from "./ui/Palette";
import Settings from "./ui/Settings";
import { QuoteCard, WordCard, WeekChart } from "./ui/Daily";
import { badges } from "./badges";
import { confetti, initRipple, onFx, toast } from "./ui/fx";

// Le sezioni pesanti si caricano solo quando servono (e la barra in alto avanza mentre arrivano)
const loaders = {
  path: () => import("./PathHub"), grammar: () => import("./GrammarLab"), trans: () => import("./TranslationStudio"),
  discover: () => import("./Discover"), profile: () => import("./ProfilePanel"), errors: () => import("./ErrorBook"),
};
const PathHub = lazy(loaders.path), GrammarLab = lazy(loaders.grammar), TranslationStudio = lazy(loaders.trans), Discover = lazy(loaders.discover), ProfilePanel = lazy(loaders.profile), ErrorBook = lazy(loaders.errors);
const MemoryLab = lazy(() => import("./MemoryLab")), Tutors = lazy(() => import("./Tutors"));

const TABS = [["Home", "Home", "home"], ["Learning Path", "Percorso", "path"], ["Translation Studio", "Studio", "lang"], ["Discover", "Scopri", "compass"], ["Tutors", "Ripetizioni", "mail"], ["Profile", "Profilo", "user"]] as const;
type Tab = (typeof TABS)[number][0] | "Grammar Lab" | "Memory";
const NAME: Record<Lang, string> = { grc: "Greco antico", lat: "Latino" };
const HELLO: Record<Lang, string> = { lat: "Salve", grc: "Χαῖρε" };

type Sy = ReturnType<typeof useSync>;
function Shell({ s, setS, replace, sync }: { s: State; setS: Dispatch<SetStateAction<State>>; replace: (n: State) => void; sync: Sy }) {
  const [pal, setPal] = useState(false), [setts, setSetts] = useState(false), [focus, setFocusOn] = useState(false), [showTop, setShowTop] = useState(false);
  const [tab, setTab] = useState<Tab>("Home"), [ready, setReady] = useState(false), [auth, setAuth] = useState(false), [tour, setTour] = useState(false), [up, setUp] = useState<string | null>(null);
  const lang = s.lang, accent = lang === "grc" ? "var(--grc)" : "var(--lat)", xp = s.xp[lang], rk = rank(xp);
  const go = useCallback((x: string) => { setTab(x as Tab); window.scrollTo({ top: 0, behavior: "smooth" }); }, []);

  useEffect(() => initRipple(), []);
  useEffect(() => onFx((e) => { if (e.t === "focus") setFocusOn(e.on); }), []);
  useEffect(() => { // scorciatoie da tastiera
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((v) => !v); return; }
      if (e.altKey && /^[1-6]$/.test(e.key)) { e.preventDefault(); go(TABS[+e.key - 1][0]); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [go]);
  useEffect(() => { // connessione + pulsante "torna su"
    const on = () => toast("Di nuovo online", "ok"), off = () => toast("Sei offline: i dati restano salvati sul dispositivo"), sc = () => setShowTop(scrollY > 700);
    addEventListener("online", on); addEventListener("offline", off); addEventListener("scroll", sc, { passive: true });
    return () => { removeEventListener("online", on); removeEventListener("offline", off); removeEventListener("scroll", sc); };
  }, []);

  // ── avvio: aspetta font + blocco Home; poi, la prima volta, parte il tutorial
  const [tasks] = useState(() => [document.fonts?.ready ?? Promise.resolve(), loaders.path()]);
  const onReady = () => {
    setReady(true);
    let seen = false; try { seen = localStorage.getItem(TOUR_KEY) === "1"; } catch { /* storage bloccato */ }
    if (!seen) setTimeout(() => setTour(true), 500);
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
    idle(() => { Object.values(loaders).forEach((l) => { void l(); }); }); // precarica le altre sezioni
  };
  const closeTour = (done: boolean) => { setTour(false); try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* */ } if (done) toast("Buono studio!", "ok"); };

  // ── celebrazioni: reagiscono solo a modifiche locali recenti (non al caricamento dal cloud)
  const prev = useRef({ xp: s.xp.lat + s.xp.grc, rank: rank(s.xp.lat + s.xp.grc).name, done: Object.keys(s.done).length, streak: s.streak ?? 0, goal: false, badges: badges(s).filter((b) => b[2]).length });
  useEffect(() => {
    const total = s.xp.lat + s.xp.grc, p = prev.current, fresh = Date.now() - (s.updatedAt ?? 0) < 1500;
    const doneN = Object.keys(s.done).length, bn = badges(s).filter((b) => b[2]).length, r = rank(total).name, goal = (s.xpLog?.[today()] ?? 0) >= (s.profile?.dailyGoal ?? 20);
    if (fresh) {
      if (total > p.xp) toast(`+${total - p.xp} XP`, "xp");
      if (r !== p.rank && total > p.xp) { setUp(r); confetti(1.4); }
      else if (doneN > p.done) { confetti(0.9); toast("Lezione completata", "ok"); }
      else if (goal && !p.goal) { confetti(0.8); toast("Obiettivo di oggi raggiunto", "ok"); }
      if ((s.streak ?? 0) > p.streak && p.streak > 0) toast(`${s.streak} giorni di fila`, "ok");
      if (bn > p.badges) { const nb = badges(s).filter((b) => b[2])[bn - 1]; toast(`Nuova medaglia: ${nb?.[0] ?? ""}`, "ok"); confetti(0.6); }
    }
    prev.current = { xp: total, rank: r, done: doneN, streak: s.streak ?? 0, goal, badges: bn };
  }, [s]); // eslint-disable-line

  // ── cambio tema con cerchio che si allarga dal pulsante
  const toggleTheme = (e: React.MouseEvent) => {
    const next = s.theme === "dark" ? "light" : "dark", apply = () => { document.documentElement.classList.toggle("dark", next === "dark"); setS({ ...s, theme: next }); };
    const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void> } };
    if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
    const x = e.clientX, y = e.clientY, rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    doc.startViewTransition(apply).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] }, { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" })).catch(() => undefined);
  };

  // ── indicatore scorrevole della navigazione
  const navRef = useRef<HTMLElement>(null), [ind, setInd] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const m = () => { const b = navRef.current?.querySelector<HTMLElement>("[aria-current=page]"); if (b) setInd({ x: b.offsetLeft + b.offsetWidth * 0.2, w: b.offsetWidth * 0.6 }); };
    m(); addEventListener("resize", m); return () => removeEventListener("resize", m);
  }, [tab, ready]);

  const prefs = usePrefs(), show = (k: string) => !prefs.hide.includes(k), [cust, setCust] = useState(false);
  const isStudio = tab === "Translation Studio" || tab === "Grammar Lab" || tab === "Memory";
  useEffect(() => { setOnDone((min) => { setS((p) => ({ ...p, focus: { ...p.focus, [today()]: (p.focus?.[today()] ?? 0) + min } })); toast(`Sessione completata: ${min} minuti`, "ok"); }); }, []); // eslint-disable-line
  const goal = s.profile?.dailyGoal ?? 20, got = s.xpLog?.[today()] ?? 0, pct = rk.next ? (xp - rk.from) / (rk.next - rk.from) : 1;
  const hour = new Date().getHours(), part = hour < 6 ? "Notte fonda" : hour < 13 ? "Buongiorno" : hour < 19 ? "Buon pomeriggio" : "Buonasera";

  const cmds: Cmd[] = [
    ...TABS.map(([k, label, ic], n) => ({ id: k, label: `Vai a ${label}`, hint: `Alt+${n + 1}`, icon: ic, run: () => go(k) })),
    { id: "lat", label: "Studia latino", icon: "book", run: () => setS({ ...s, lang: "lat" }) },
    { id: "grc", label: "Studia greco", icon: "book", run: () => setS({ ...s, lang: "grc" }) },
    { id: "focus", label: "Apri il timer Pomodoro", hint: "Concentrazione", icon: "clock", run: () => pomodoro.open(true) },
    { id: "gramma", label: "Chiedi a Gramma (grammatica)", icon: "book", run: () => { openBot(setS, "gramm"); go("Grammar Lab"); } },
    { id: "lectio", label: "Chiedi a Lectio (letteratura)", icon: "compass", run: () => { openBot(setS, "lett"); go("Discover"); } },
    { id: "theme", label: s.theme === "dark" ? "Passa al tema chiaro" : "Passa al tema scuro", icon: s.theme === "dark" ? "sun" : "moon", run: () => setS({ ...s, theme: s.theme === "dark" ? "light" : "dark" }) },
    { id: "set", label: "Impostazioni", hint: "suoni, testo", icon: "sliders", run: () => setSetts(true) },
    { id: "tour", label: "Rivedi il tutorial", icon: "help", run: () => setTour(true) },
    { id: "acc", label: sync.email ? "Il tuo account" : "Accedi o registrati", icon: "user", run: () => setAuth(true) },
  ];
  const share = async () => {
    const text = `Ho ${s.xp.lat + s.xp.grc} XP e ${s.streak ?? 0} giorni di fila su CΛV Classics: latino e greco.`;
    try { if (navigator.share) await navigator.share({ title: "CΛV Classics", text, url: location.origin }); else { await navigator.clipboard.writeText(`${text} ${location.origin}`); toast("Testo copiato", "ok"); } } catch { /* condivisione annullata */ }
  };
  const langRow = (l: Lang) => { const x = s.xp[l], r = rank(x); return (
    <div key={l}><div className="flex items-baseline justify-between text-sm"><b>{NAME[l]}</b><span className="tabular-nums" style={{ color: "var(--muted)" }}>{r.name} · {x} XP</span></div><div className="mt-1.5"><Bar value={r.next ? ((x - r.from) / (r.next - r.from)) * 100 : 100} gold={!r.next} /></div></div>); };

  return (
    <div className="app text-[color:var(--text)]" style={{ ["--accent" as string]: accent }}>
      <LoadingBar /><Confetti /><Toasts />
      {!ready && <Splash tasks={tasks} onDone={onReady} />}

      <header className="sticky top-0 z-30 border-b backdrop-blur-xl" style={{ borderColor: "var(--line)", background: "color-mix(in oklab, var(--bg) 78%, transparent)" }}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5">
          <button onClick={() => go("Home")} aria-label="Vai alla Home" className="flex items-center gap-2.5" style={{ background: "none", border: 0, color: "inherit" }}><Mark size={32} /><span className="hidden sm:inline"><Wordmark /></span></button>
          <div className="flex items-center gap-2">
            <button onClick={() => setPal(true)} aria-label="Cerca" className="hidden h-9 items-center gap-2 rounded-full border pl-3 pr-2 text-sm md:flex" style={{ borderColor: "var(--line)", background: "var(--surface-2)", color: "var(--muted)" }}><Icon n="search" size={15} />Cerca<kbd className="kbd">Ctrl K</kbd></button>
            <div className="seg" data-tour="lang" role="group" aria-label="Lingua">
              <span className="pill" style={{ transform: lang === "grc" ? "translateX(100%)" : "none" }} />
              {(["lat", "grc"] as Lang[]).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setS({ ...s, lang: l })}><span aria-hidden="true" className="lg">{l === "lat" ? "Λ" : "Ω"}</span>{l === "lat" ? "Latino" : "Greco"}</button>)}
            </div>
            <FocusChip />
          <button data-tour="theme" aria-label="Cambia tema" onClick={toggleTheme} className="grid h-9 w-9 place-items-center rounded-full border" style={{ borderColor: "var(--line)", background: "var(--surface-2)" }}>
              <span key={s.theme} style={{ display: "inline-flex", animation: "pop .5s var(--ease)" }}><Icon n={s.theme === "dark" ? "sun" : "moon"} size={17} /></span>
            </button>
            <button aria-label="Impostazioni" title="Impostazioni" onClick={() => setSetts(true)} className="hidden h-9 w-9 place-items-center rounded-full border sm:grid" style={{ borderColor: "var(--line)", background: "var(--surface-2)" }}><Icon n="sliders" size={17} /></button>
            <button aria-label="Guida" title="Guida" onClick={() => setTour(true)} className="hidden h-9 w-9 place-items-center rounded-full border lg:grid" style={{ borderColor: "var(--line)", background: "var(--surface-2)" }}><Icon n="help" size={17} /></button>
            <button data-tour="account" aria-label={sync.email ? "Il tuo account" : "Accedi"} onClick={() => setAuth(true)} className="flex h-9 items-center gap-2 rounded-full border pl-1 pr-1 text-sm font-semibold sm:pr-3" style={{ borderColor: "var(--line)", background: "var(--surface-2)" }}>
              {sync.email ? <><Avatar sync={sync} size={28} /><span className="hidden sm:inline">{sync.status === "syncing" ? "Sync…" : "Account"}</span></> : <><span className="grid h-7 w-7 place-items-center rounded-full" style={{ background: "var(--surface)" }}><Icon n="user" size={15} /></span><span className="hidden pr-1 sm:inline">Accedi</span></>}
            </button>
          </div>
        </div>
        <div className="meander mx-auto max-w-5xl" style={{ height: 6, opacity: 0.35 }} />
      </header>

      <nav ref={navRef} data-tour="nav" data-hidden={focus} aria-label="Sezioni" className="bottom-nav fixed inset-x-0 bottom-0 z-30 md:z-20">
        <div className="relative mx-auto grid max-w-5xl grid-cols-6">
          <span className="nav-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} />
          {TABS.map(([k, label, ic]) => (
            <button key={k} className="tab flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold md:flex-row md:justify-center md:gap-2 md:py-3 md:text-sm" aria-current={tab === k || (k === "Translation Studio" && isStudio) ? "page" : undefined} onClick={() => go(k)} onPointerEnter={() => { if (k === "Learning Path") void loaders.path(); }}>
              <Icon n={ic} size={21} /><span>{label}</span>
            </button>))}
        </div>
      </nav>

      <main className="mx-auto max-w-5xl px-4 pb-32 pt-5 md:pb-12" aria-live="polite">
        <Suspense fallback={<PageSkeleton />}>
          <div key={tab + lang} className={tab === "Home" ? "page space-y-4" : "page mx-auto max-w-3xl space-y-4"}>
            {isStudio && <SubTabs items={[["Translation Studio", "Traduzione"], ["Memory", "Memoria"], ["Grammar Lab", "Gramma e tabelle"]] as const} value={tab as "Translation Studio" | "Memory" | "Grammar Lab"} onChange={(v) => go(v)} />}
            {tab === "Memory" && <MemoryLab s={s} setS={setS} go={go} />}
            {tab === "Tutors" && <Tutors go={go} />}
            {tab === "Home" && <>
              <section className="hero relative overflow-hidden p-5 sm:p-7" data-tour="progress">
                <button className="home-custom" onClick={() => setCust(true)} aria-label="Personalizza la Home" title="Personalizza la Home"><Icon n="sliders" size={16} /></button>
                <div className="pointer-events-none absolute -right-10 -top-16 select-none font-serif text-[15rem] leading-none opacity-[.05]" aria-hidden="true">{lang === "grc" ? "Ω" : "S"}</div>
                <div className="flex items-center justify-between gap-5">
                  <div className="min-w-0">
                    <p className="text-sm" style={{ color: "var(--muted)" }}>{part} · {NAME[lang]}</p>
                    <h1 key={lang} className="mt-1 text-[2.6rem] sm:text-6xl" style={{ animation: "rise .6s var(--ease) both" }}>{HELLO[lang]}</h1>
                    <p className="mt-2 text-sm">Rango <b style={{ color: "var(--accent)" }}>{rk.name}</b>{rk.next ? <> · mancano <b><CountUp to={rk.next - xp} /></b> XP a {rk.next}</> : " · il massimo"}</p>
                  </div>
                  <Ring value={pct} size={typeof innerWidth === "number" && innerWidth < 640 ? 112 : 148}><div><div className="font-serif text-3xl font-semibold leading-none"><CountUp to={xp} /></div><div className="mt-1 text-[11px] font-semibold" style={{ color: "var(--muted)" }}>XP</div></div></Ring>
                </div>
                <div className={"mt-5 grid-cols-3 gap-2 text-center text-sm " + (show("stats") ? "grid" : "hidden")}>
                  <div className="rounded-xl p-2.5" style={{ background: "var(--surface-2)" }}><span className="flame inline-flex" style={{ color: (s.streak ?? 0) > 0 ? "var(--gold)" : "var(--muted)" }}><Icon n="flame" size={20} fill={(s.streak ?? 0) > 0} /></span><div className="font-semibold"><CountUp to={s.streak ?? 0} /> giorni</div></div>
                  <div className="rounded-xl p-2.5" style={{ background: "var(--surface-2)" }}><span className="inline-flex" style={{ color: got >= goal ? "#2fa56f" : "var(--accent)" }}><Icon n={got >= goal ? "check" : "target"} size={20} /></span><div className="font-semibold"><CountUp to={got} />/{goal} oggi</div></div>
                  <div className="rounded-xl p-2.5" style={{ background: "var(--surface-2)" }}><span className="inline-flex" style={{ color: "var(--muted)" }}><Icon n="book" size={20} /></span><div className="font-semibold"><CountUp to={s.errors.length} /> errori</div></div>
                </div>
              </section>
              {show("langs") && <LangCards s={s} setS={setS} go={go} />}
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
                <div className="lg:col-start-1">{show("extras") && <HomeExtras s={s} go={go} />}</div>
                <aside className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">{show("quote") && <QuoteCard lang={lang} />}{show("week") && <WeekChart s={s} />}{show("word") && <WordCard />}</aside>
                <div className="lg:col-start-1" data-tour="tutor">{show("bots") && <BotLauncher s={s} setS={setS} go={go} />}</div>
              </div>
            </>}
            {tab === "Learning Path" && <PathHub s={s} setS={setS} go={go} />}
            {tab === "Grammar Lab" && <GrammarLab s={s} setS={setS} go={go} />}
            {tab === "Translation Studio" && <TranslationStudio s={s} setS={setS} go={go} />}
            {tab === "Discover" && <Discover s={s} setS={setS} go={go} />}
            {tab === "Profile" && <>
            <header className="prof-hero"><span className="prof-avatar" aria-hidden="true">{(sync.email || "?")[0].toUpperCase()}</span><div><b>{sync.email || "Ospite"}</b><p>{sync.email ? "Account attivo: i progressi si sincronizzano" : "Accedi per salvare i progressi su ogni dispositivo"}</p></div></header>
              <section className="space-y-4 p-5">
                <div className="flex items-center gap-3">{sync.email ? <Avatar sync={sync} size={46} /> : <span style={{ color: "var(--text)" }}><Mark size={46} /></span>}<div className="min-w-0"><h2 className="m-0 truncate">{sync.name || sync.email || "Studente"}</h2><p className="text-sm" style={{ color: "var(--muted)" }}>{s.streak ?? 0} giorni di fila · {s.errors.length} errori nel quaderno</p></div></div>
                {langRow("lat")}{langRow("grc")}
                <div className="flex flex-wrap gap-2 text-sm">
                  <button onClick={share} className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5"><Icon n="share" size={15} />Condividi</button>
                  <button onClick={() => setSetts(true)} className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5"><Icon n="sliders" size={15} />Impostazioni</button>
                  <button onClick={() => setTour(true)} className="rounded-lg border px-3 py-1.5">Tutorial</button>
                  <button onClick={() => { if (confirm("Cancellare tutti i dati locali?")) { localStorage.removeItem("cav-classics:v1"); location.reload(); } }} className="rounded-lg border px-3 py-1.5">Azzera dati</button>
                </div>
              </section>
              <Account sync={sync} s={s} replace={replace} openAuth={() => setAuth(true)} />
              <ProfilePanel s={s} setS={setS} />
              <AccountTools signedIn={!!sync.email} /><ApiKeys signedIn={!!sync.email} /><ErrorBook s={s} setS={setS} go={go} />
            </>}
          </div>
        </Suspense>
      </main>

      <button aria-label="Torna su" onClick={() => scrollTo({ top: 0, behavior: "smooth" })} className="fab" data-show={showTop && !focus}><Icon n="up" size={20} /></button>
      <AuthSheet open={auth} onClose={() => setAuth(false)} sync={sync} />
      <Palette open={pal} onClose={() => setPal(false)} cmds={cmds} />
      <FocusSheet s={s} />
      <Notices enabled={!!sync.email} />
      <ConsentGate email={sync.email} />
      <RatingPrompt s={s} setS={setS} />
      <HomeCustomize open={cust} onClose={() => setCust(false)} />
      <Settings open={setts} onClose={() => setSetts(false)} onTour={() => setTour(true)} />
      <Tutorial open={tour} onClose={closeTour} go={go} />
      <Overlay open={!!up} onClose={() => setUp(null)}>
        <div className="p-8 text-center">
          <div className="mx-auto w-fit" style={{ animation: "pop .7s var(--ease) both", color: "var(--text)" }}><Mark size={84} /></div>
          <p className="mt-4 text-sm" style={{ color: "var(--muted)" }}>Nuovo rango</p>
          <h2 className="mt-1 text-4xl" style={{ color: "var(--accent)" }}>{up}</h2>
          <p className="mt-3 text-sm" style={{ color: "var(--muted)" }}>Hai {s.xp.lat + s.xp.grc} XP in totale. Continua così.</p>
          <button onClick={() => setUp(null)} className="btn mt-5">Avanti</button>
        </div>
      </Overlay>
    </div>
  );
}

// Accesso obbligatorio: senza account si vede solo l'anteprima. Senza Supabase configurato (sviluppo locale) l'app e' libera.
export default function App() {
  const [s, setS, replace] = useStore();
  const sync = useSync(s, replace);
  if (supabaseConfigured && !sync.email) {
    if (sync.status === "loading") return <div className="app grid min-h-screen place-items-center" style={{ color: "var(--text)" }}><LoadingBar /><Mark size={72} /></div>;
    return <Landing sync={sync} />;
  }
  return <Shell s={s} setS={setS} replace={replace} sync={sync} />;
}
