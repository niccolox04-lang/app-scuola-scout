import Overlay from "./Overlay";
import { HOME_BLOCKS, homeOrder, setPrefs, usePrefs } from "./prefs";
const BLOCKS: [string, string, string][] = [["review", "Ripasso di oggi", "5 parole in scadenza e un errore da ricordare"], ["stats", "Statistiche del giorno", "Serie, obiettivo ed errori"], ["langs", "Le tue due lingue", "Latino e greco affiancati"], ["extras", "Continua e ripassi", "Prossima lezione e parole da ripassare"], ["bots", "Gramma e Lectio", "Scorciatoie ai due tutor"], ["quote", "Frase del giorno", "Una citazione dal mondo classico"], ["word", "Parola del giorno", "Un termine da scoprire"], ["week", "Grafico della settimana", "Il tuo impegno negli ultimi giorni"]];
function Row({ label, hint, on, set }: { label: string; hint: string; on: boolean; set: (v: boolean) => void }) {
  return <div className="flex items-center justify-between gap-4 py-2.5" style={{ borderTop: "1px solid var(--line)" }}><div><p className="font-semibold">{label}</p><p className="text-xs" style={{ color: "var(--muted)" }}>{hint}</p></div>
    <button role="switch" aria-checked={on} aria-label={label} data-on={on} onClick={() => set(!on)} className="switch" data-no-ripple><span /></button></div>;
}
// Personalizzazione della sola Home: quali blocchi mostrare e alcune scelte grafiche.
const move = (arr: string[], i: number, d: number) => { const n = [...arr]; [n[i], n[i + d]] = [n[i + d], n[i]]; setPrefs({ order: n }); };
export default function HomeCustomize({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = usePrefs(), toggle = (k: string, v: boolean) => setPrefs({ hide: v ? p.hide.filter((x) => x !== k) : [...new Set([...p.hide, k])] });
  return <Overlay open={open} onClose={onClose} title="Personalizza la Home">
    <div className="px-5 pb-5 pt-2 text-sm">
      <p className="mb-1 font-semibold">Blocchi della Home</p>
      {BLOCKS.map(([k, l, h]) => <Row key={k} label={l} hint={h} on={!p.hide.includes(k)} set={(v) => toggle(k, v)} />)}
      <p className="mb-1 mt-4 font-semibold">Ordine dei blocchi</p>
      <ol className="mb-3 space-y-1.5">{homeOrder(p.order).map((k, i, arr) => <li key={k} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2" style={{ border: "1px solid var(--line)" }}>
        <span>{({ langs: "Le tue due lingue", review: "Ripasso di oggi", extras: "Continua e ripassi", bots: "Gramma e Lectio", week: "Grafico della settimana", quote: "Frase del giorno", word: "Parola del giorno" } as Record<string, string>)[k] ?? k}</span>
        <span className="flex gap-1"><button aria-label={`Sposta ${k} su`} disabled={i === 0} onClick={() => move(arr, i, -1)}>▲</button><button aria-label={`Sposta ${k} giù`} disabled={i === arr.length - 1} onClick={() => move(arr, i, 1)}>▼</button></span></li>)}</ol>
      <p className="mb-1 mt-4 font-semibold">Aspetto</p>
      <Row label="Sfondo animato" hint="Aurora morbida dietro i contenuti" on={p.aurora} set={(v) => setPrefs({ aurora: v })} />
      <Row label="Messaggi e coriandoli" hint="Notifiche a comparsa e festeggiamenti" on={p.popups} set={(v) => setPrefs({ popups: v })} />
      <Row label="Spaziatura compatta" hint="Più contenuti sullo schermo" on={p.compact} set={(v) => setPrefs({ compact: v })} />
      <Row label="Riduci le animazioni" hint="Meno movimento" on={p.reduce} set={(v) => setPrefs({ reduce: v })} />
      <button className="btn-ghost mt-4 w-full" onClick={() => setPrefs({ hide: [], aurora: true, popups: true, compact: false, order: [...HOME_BLOCKS] })}>Ripristina la Home</button>
    </div></Overlay>;
}
