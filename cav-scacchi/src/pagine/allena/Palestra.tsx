import { APERTURE, FINALI } from '../../contenuti/repertorio.ts';
import { TEMI } from '../../contenuti/temi.ts';
import { useApp } from '../../lib/contesto.tsx';
import { plurale } from '../../lib/formato.ts';
import { rpc } from '../../lib/supabase.ts';
import { A, Barra, Testata, useDati } from '../../ui/Comuni.tsx';
import { Icona, type NomeIcona } from '../../ui/Icona.tsx';

export interface Stats { themes: Record<string, { n: number; ok: number }>; seen: string[]; records: Record<string, number> }
export interface Reviews { due: { id: string; fen: string; solutions: string[]; line: string[]; played: string | null; theme: string; box: number }[]; dueCount: number; learning: number; learned: number; nextAt: string | null }

export default function Palestra() {
  const { me } = useApp(); const { data: st } = useDati(() => rpc<Stats>('puzzle_stats'), []); const { data: rv } = useDati(() => rpc<Reviews>('my_reviews'), []);
  const Voce = ({ to, i, t, s, c, n }: { to: string; i: NomeIcona; t: string; s: string; c: string; n?: React.ReactNode }) => <A to={to} className={`attrezzo w-${c}`}><span className="attr-i"><Icona n={i} /></span><span><b>{t}</b><small>{s}</small></span>{n !== undefined && <span className="attr-n">{n}</span>}</A>;
  return <><Testata t="Palestra" s="Scegli tu che cosa allenare." />
    <div className="attrezzi">
      <Voce to="/palestra/giorno" i="calendario" c="oro" t="Esercizio del giorno" s={me.today.daily ? 'Fatto. Domani ne arriva un altro' : 'Uguale per tutta la scuola, 15 punti'} n={me.today.daily ? <Icona n="fatto" /> : undefined} />
      <Voce to="/palestra/ripasso" i="ripeti" c="rosa" t="I tuoi errori" s={!rv ? 'Controllo…' : rv.dueCount ? `${plurale(rv.dueCount, 'esercizio pronto', 'esercizi pronti')} da ripassare` : rv.learning ? `${rv.learning} in memoria, nessuno per ora` : 'Nascono dalle tue partite'} n={rv?.dueCount || undefined} />
      <Voce to="/palestra/tattiche" i="bersaglio" c="indaco" t="Tattiche al tuo livello" s="Temi mescolati, difficoltà che si adatta" n={me.ratings.tattiche.rating} />
      <Voce to="/palestra/assalto" i="lampo" c="corallo" t="Assalto" s="Tre minuti, tre errori: quante ne risolvi?" n={st?.records.assalto} />
      <Voce to="/palestra/sopravvivenza" i="cuore" c="viola" t="Sopravvivenza" s="Senza tempo, sempre più difficile" n={st?.records.sopravvivenza} />
      <Voce to="/palestra/coordinate" i="occhio" c="cielo" t="Coordinate" s="Trenta secondi per trovare le case" n={st?.records.coordinate} />
      <Voce to="/gioca/su-misura" i="bacchetta" c="menta" t="Allenamento su misura" s="Descrivi a parole che cosa vuoi migliorare" />
      <Voce to="/palestra/piano" i="grafico" c="indaco" t="Punti deboli e piano" s="Dove sbagli di più, e sette giorni per migliorare" />
    </div>
    <section className="blocco"><h2>Tattiche per tema</h2><div className="temi">{TEMI.map((t) => { const x = st?.themes[t.id]; return <A key={t.id} to={`/palestra/tattiche?tema=${t.id}`} className="tema"><b>{t.n}</b><small>{x ? `${x.ok} su ${x.n} risolte` : t.d}</small>{x && <Barra v={x.ok} max={x.n} label="Risolte" />}</A>; })}</div></section>
    <section className="blocco"><h2>Aperture</h2><div className="temi">{APERTURE.map((a) => <A key={a.id} to={`/palestra/aperture/${a.id}`} className="tema"><b><span className={`pallino ${a.c}`} />{a.n}</b><small>{a.d}</small></A>)}</div></section>
    <section className="blocco"><h2>Finali da giocare</h2><div className="temi">{FINALI.map((f) => <A key={f.id} to={`/palestra/finali/${f.id}`} className="tema"><b>{f.n}</b><small>{f.g === 'draw' ? 'Tieni la patta' : f.g === 'mate' ? 'Dai scacco matto' : 'Promuovi il pedone'}</small></A>)}</div></section></>;
}
