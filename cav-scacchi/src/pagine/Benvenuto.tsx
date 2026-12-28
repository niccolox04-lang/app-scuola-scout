import { useEffect, useState } from 'react';
import { MONDI } from '../contenuti/cammino.ts';
import { useApp } from '../lib/contesto.tsx';
import { go } from '../lib/rotta.ts';
import { rpc } from '../lib/supabase.ts';
import type { PieceType } from '../lib/tipi.ts';
import { PEZZO } from '../lib/formato.ts';
import { Pezzo } from '../scacchiera/Scacchiera.tsx';
import { Dice } from '../ui/Camillo.tsx';
import { A, Avatar, COLORI, Scelte, Tasto } from '../ui/Comuni.tsx';
import { Veduta } from '../ui/Paesaggio.tsx';

export function useNick(v: string, mio?: string | null) {
  const [st, setSt] = useState<'vuoto' | 'corto' | 'cerco' | 'ok' | 'no'>('vuoto');
  useEffect(() => {
    if (!v) return setSt('vuoto'); if (v === mio) return setSt('ok'); if (!/^[A-Za-z0-9_]{3,18}$/.test(v)) return setSt('corto');
    setSt('cerco'); let on = true; const t = setTimeout(() => rpc<boolean>('nickname_available', { p_nickname: v }).then((x) => on && setSt(x ? 'ok' : 'no')).catch(() => on && setSt('vuoto')), 350);
    return () => { on = false; clearTimeout(t); };
  }, [v, mio]);
  return st;
}
export const CampoNick = ({ v, set, st }: { v: string; set: (s: string) => void; st: string }) => <label className="campo"><span>Nickname</span><input value={v} maxLength={18} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => set(e.target.value.trim())} aria-invalid={st === 'no'} /><small className={st === 'ok' ? 'ok' : st === 'no' ? 'err' : ''} role="status">{st === 'ok' ? 'Disponibile' : st === 'no' ? 'Già preso o non permesso' : st === 'cerco' ? 'Controllo…' : 'Da 3 a 18 lettere, numeri o _. Non usare nome e cognome.'}</small></label>;
export function CampoClasse({ staff, setStaff, year, setYear, sec, setSec }: { staff: boolean; setStaff: (b: boolean) => void; year: number | null; setYear: (n: number) => void; sec: string | null; setSec: (s: string) => void }) {
  return <><Scelte label="Chi sei" value={staff ? 's' : 'c'} onChange={(v) => setStaff(v === 's')} options={[{ v: 'c', t: 'Studio qui' }, { v: 's', t: 'Lavoro qui' }]} />{!staff && <div className="due"><div className="campo"><span>Anno</span><Scelte label="Anno" className="strette" value={year ?? 0} onChange={setYear} options={[1, 2, 3, 4, 5].map((n) => ({ v: n, t: n }))} /></div><div className="campo"><span>Sezione</span><Scelte label="Sezione" className="strette quattro" value={sec ?? ''} onChange={setSec} options={[...'ABCDEFGH'].map((s) => ({ v: s, t: s }))} /></div></div>}</>;
}
export const CampoAvatar = ({ piece, setPiece, color, setColor }: { piece: PieceType; setPiece: (p: PieceType) => void; color: string; setColor: (c: string) => void }) => (
  <div className="fai-avatar"><Avatar piece={piece} color={color} /><div className="colonna"><div className="fila" role="group" aria-label="Pezzo">{(['p', 'n', 'b', 'r', 'q', 'k'] as PieceType[]).map((p) => <button type="button" key={p} className="scelta-pz" aria-label={PEZZO[p]} aria-pressed={p === piece} onClick={() => setPiece(p)}><Pezzo p={`w${p.toUpperCase()}`} /></button>)}</div><div className="fila" role="group" aria-label="Colore">{COLORI.map((c) => <button type="button" key={c} className={`scelta-col av-${c}`} aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} />)}</div></div></div>
);

const LIV = [{ v: 2, t: 'Mai giocato', s: 'Parto dalla scacchiera vuota' }, { v: 3, t: 'So muovere i pezzi', s: 'Ripasso le regole' }, { v: 4, t: 'Gioco ogni tanto', s: 'Voglio vedere meglio le minacce' }, { v: 5, t: 'Gioco spesso', s: 'Dritto alle tattiche' }];
export default function Benvenuto() {
  const { refresh, fail, signOut } = useApp(); const [n, setN] = useState(0);
  const [nick, setNick] = useState(''); const [piece, setPiece] = useState<PieceType>('p'); const [color, setColor] = useState('indaco'); const [staff, setStaff] = useState(false); const [year, setYear] = useState<number | null>(null); const [sec, setSec] = useState<string | null>(null); const [start, setStart] = useState(2); const [goal, setGoal] = useState(40); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const st = useNick(nick);
  async function end() {
    setBusy(true);
    try { await rpc('save_profile', { p_nickname: nick, p_year: year, p_section: sec, p_staff: staff, p_piece: piece, p_color: color, p_goal: goal, p_start_world: start, p_in_rankings: true, p_accept_privacy: ok }); await refresh(); go('/', true); } catch (e) { fail(e); setBusy(false); }
  }
  const P = [
    { t: 'Ciao, sono Camillo.', x: 'Sono un pedone, come te. Come ti chiamiamo alla scacchiera?', body: <><CampoNick v={nick} set={setNick} st={st} /><CampoAvatar {...{ piece, setPiece, color, setColor }} /></>, can: st === 'ok' },
    { t: 'Di che classe sei?', x: 'I tuoi punti aiutano la tua classe a salire in classifica.', body: <CampoClasse {...{ staff, setStaff, year, setYear, sec, setSec }} />, can: staff || Boolean(year && sec) },
    { t: 'Quanto conosci gli scacchi?', x: `Partirai dal mondo «${MONDI.find((m) => m.n === start)!.t}».${start > 2 ? ' Quelli prima restano aperti.' : ''}`, body: <Scelte label="Livello" className="in-colonna" value={start} onChange={setStart} options={LIV} />, can: true },
    { t: 'Quanto vuoi allenarti?', x: 'Bastano pochi minuti, ma ogni giorno. Potrai cambiare idea.', body: <><Scelte label="Obiettivo del giorno" className="in-colonna" value={goal} onChange={setGoal} options={[{ v: 20, t: 'Leggero', s: '20 punti, circa 5 minuti' }, { v: 40, t: 'Regolare', s: '40 punti, circa 10 minuti' }, { v: 60, t: 'Serio', s: '60 punti, circa 15 minuti' }, { v: 100, t: 'Da torneo', s: '100 punti, circa 25 minuti' }]} /><label className="spunta"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>Ho letto l'<a href="/privacy" target="_blank" rel="noreferrer">informativa sulla privacy</a> e la accetto.</span></label></>, can: ok },
  ][n];
  return <main className={`benvenuto-s l${start}`}><Veduta n={start} className="porta-vista" /><div className="benvenuto"><div className="passi" aria-label={`Passo ${n + 1} di 4`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i <= n ? 'si' : ''} />)}</div><Dice umore={n === 3 ? 'festa' : 'sereno'}><h2>{P.t}</h2><p>{P.x}</p></Dice><div className="colonna foglio">{P.body}</div>
    <div className="fila benvenuto-t">{n > 0 ? <Tasto tono="chiaro" onClick={() => setN(n - 1)}>Indietro</Tasto> : <Tasto tono="testo" onClick={signOut}>Esci</Tasto>}<span className="spazio" /><Tasto disabled={!P.can} attesa={busy} onClick={() => (n < 3 ? setN(n + 1) : end())}>{n < 3 ? 'Avanti' : 'Comincia il Cammino'}</Tasto></div><A to="/privacy" className="sr">Privacy</A></div></main>;
}
