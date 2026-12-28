import { useState } from 'react';
import { BOT, type Bot } from '../../gioco/bot.ts';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import type { Color } from '../../lib/tipi.ts';
import { Dialogo, Scelte, Tasto, Testata, useDati } from '../../ui/Comuni.tsx';
import { Icona } from '../../ui/Icona.tsx';

export const Emblema = ({ b }: { b: Bot }) => <span className={`emblema w-${b.colore}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={b.segno} /></svg></span>;
export default function Personaggi() {
  const { data } = useDati(() => rpc<{ beaten: string[] }>('solo_history'), []); const [b, setB] = useState<Bot | null>(null); const [col, setCol] = useState<Color | 'r'>('r'); const [cieca, setCieca] = useState(false);
  const beat = (x: Bot) => data?.beaten.includes(`bot-${x.id}`); const next = BOT.find((x) => !beat(x));
  return <><Testata t="Personaggi" s="Dal cane Argo ad Atena. Scegli chi sfidare." indietro="/gioca" /><div className="bot-lista">{BOT.map((x) => <button type="button" key={x.id} className={`bot ${beat(x) ? 'battuto' : ''} ${data && next?.id === x.id ? 'prossimo' : ''}`} onClick={() => setB(x)}><Emblema b={x} /><span><b>{x.n}</b><small>{x.d}</small></span><span className="bot-e">{beat(x) ? <Icona n="fatto" /> : null}{x.elo}</span></button>)}</div><p className="nota">Il numero indica la forza, in modo approssimativo.</p>
    <Dialogo open={Boolean(b)} onClose={() => setB(null)} title={b?.n ?? ''}>{b && <><div className="fila"><Emblema b={b} /><p className="cita">«{b.ciao}»</p></div><div className="campo"><span>Il tuo colore</span><Scelte label="Il tuo colore" value={col} onChange={setCol} options={[{ v: 'w', t: 'Bianco' }, { v: 'r', t: 'A caso' }, { v: 'b', t: 'Nero' }]} /></div><label className="spunta"><input type="checkbox" checked={cieca} onChange={(e) => setCieca(e.target.checked)} /><span><b>Alla cieca</b><br /><small>I pezzi non si vedono: li tieni a mente.</small></span></label><Tasto largo onClick={() => go(`/gioca/solo?contro=bot-${b.id}&colore=${col}${cieca ? '&cieca=1' : ''}`)}>Sfida {b.n}</Tasto></>}</Dialogo></>;
}
