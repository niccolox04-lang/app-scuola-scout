import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { aperta, LEZIONI, type Lezione, MONDI, prossima, type Stato } from '../../contenuti/cammino.ts';
import { MISSIONI } from '../../contenuti/traguardi.ts';
import { useApp } from '../../lib/contesto.tsx';
import { go } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import { Pezzo } from '../../scacchiera/Scacchiera.tsx';
import { Camillo } from '../../ui/Camillo.tsx';
import { A, Barra, Caricamento, Dialogo, Guasto, Tasto, useDati } from '../../ui/Comuni.tsx';
import { Icona, type NomeIcona } from '../../ui/Icona.tsx';
import { LUOGHI, Scena, tracciato, Veduta } from '../../ui/Paesaggio.tsx';

export const IconaLezione = ({ i }: { i: string }) => ('pnbrqk'.includes(i) && i.length === 1 ? <Pezzo p={`w${i.toUpperCase()}`} /> : i === 'scacchiera' ? <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z" /><path fill="none" stroke="currentColor" strokeWidth="1.500" d="M3 3h18v18H3z" /></svg> : <Icona n={i as NomeIcona} />);

export function Missioni() {
  const { me } = useApp();
  return <section className="foglio missioni"><h2>Missioni di oggi</h2>{me.missions.map((m) => <A key={m.code} to={MISSIONI[m.code]?.to ?? '/'} className={`missione ${m.done ? 'fatta' : ''}`}><span className="mi-i"><Icona n={m.done ? 'fatto' : 'bersaglio'} /></span><span><b>{MISSIONI[m.code]?.t}</b><Barra v={m.value} max={m.goal} label={`${m.value} su ${m.goal}`} /></span><span className="mi-x">+{m.xp}</span></A>)}</section>;
}
export function Settimana() {
  const { me } = useApp();
  return <section className="foglio sett"><h2>{me.streak > 0 ? `${me.streak} ${me.streak === 1 ? 'giorno' : 'giorni'} di serie` : 'Inizia una serie'}</h2><ol>{me.week.map((d) => <li key={d.day} className={d.xp ? 'si' : ''}><span aria-hidden="true">{d.xp ? <Icona n="fiamma" piena /> : null}</span><small>{new Date(`${d.day}T12:00`).toLocaleDateString('it-IT', { weekday: 'narrow' })}</small><span className="sr">{d.xp} punti</span></li>)}</ol><p><Icona n="scudo" piena={me.freezes > 0} />{me.freezes > 0 ? `${me.freezes === 1 ? 'Uno scudo salva' : `${me.freezes} scudi salvano`} la serie se salti un giorno.` : 'Nessuno scudo: ne ottieni uno ogni 7 giorni.'}</p></section>;
}

export default function Cammino() {
  const { me } = useApp(); const { data: st, err, reload } = useDati(() => rpc<Stato>('path_state'), []);
  const [open, setOpen] = useState<Lezione | null>(null); const [lvl, setLvl] = useState(1); const cur = useRef<HTMLButtonElement>(null); const [via, setVia] = useState<'su' | 'giu' | null>(null);
  const next = useMemo(() => (st ? prossima(st, me.startWorld) : null), [st, me.startWorld]);
  useLayoutEffect(() => { if (st) cur.current?.scrollIntoView({ block: 'center' }); }, [st]);
  useEffect(() => {   // se la tua tappa esce dallo schermo compare il pulsante per tornarci
    const n = cur.current; if (!n) return;
    const o = new IntersectionObserver(([e]) => setVia(e.isIntersecting ? null : e.boundingClientRect.top < 0 ? 'su' : 'giu')); o.observe(n); return () => o.disconnect();
  }, [st, next]);
  if (err) return <Guasto testo={err} riprova={reload} />;
  if (!st || !next) return <Caricamento t="Preparo il Cammino…" />;
  const liv = (id: string) => st[id]?.level ?? 0;
  const done = LEZIONI.filter((l) => liv(l.id) > 0).length; const end = liv('t8-esame') > 0;
  const lv = open ? liv(open.id) : 0; const esame = open?.id.endsWith('-esame') ?? false; const sbloccata = open ? aperta(open.id, st, me.startWorld) : false; const libera = sbloccata || esame;
  const mondoAperto = open && MONDI.find((m) => m.lezioni.some((l) => l.id === open.id));
  const apri = (l: Lezione) => { setLvl(Math.min(3, liv(l.id) + 1)); setOpen(l); };
  return (
    <div className="cam">
      <aside className="cam-lato"><section className={`cam-ora w-${next.mondo.colore}`}><Veduta n={next.mondo.n} /><div><p>{LUOGHI[next.mondo.n]}</p><h2>{next.n}</h2><Tasto largo onClick={() => go(`/lezione/${next.id}?l=${Math.min(3, liv(next.id) + 1)}`)}>{liv(next.id) > 0 ? 'Sali di livello' : 'Continua'}</Tasto><small>{done} lezioni su {LEZIONI.length}</small></div></section><Missioni /><Settimana /></aside>
      <div className="cam-via" aria-label="Il Cammino">
        {MONDI.map((m) => {
          const fatte = m.lezioni.filter((l) => liv(l.id) > 0).length; const { h, tappe } = tracciato(m.n, m.lezioni.length);
          return (
            <section key={m.n} className={`mondo l${m.n} w-${m.colore}`} aria-label={`Traversa ${m.n}: ${m.t}`}>
              <div className="mondo-r"><header className="mondo-t"><span className="mondo-n" aria-hidden="true">{m.n}</span><div><h2>{m.t}</h2><p>{LUOGHI[m.n]}</p><Barra v={fatte} max={m.lezioni.length} label={`${fatte} tappe su ${m.lezioni.length}`} /></div><small aria-hidden="true">{fatte}/{m.lezioni.length}</small></header></div>
              <Scena n={m.n} quante={m.lezioni.length} fatte={m.lezioni.map((l) => (liv(l.id) > 0 ? '1' : '0')).join('')} aperto={aperta(m.lezioni[0].id, st, me.startWorld)} />
              <ol className="via" style={{ aspectRatio: `400 / ${h}` }}>{m.lezioni.map((l, i) => {
                const s = liv(l.id); const ok = aperta(l.id, st, me.startWorld); const is = l.id === next.id; const ex = l.id.endsWith('-esame'); const { x, y } = tappe[i];
                return <li key={l.id} className={`passo ${ex ? 'porta-e' : x > 215 ? 'sx' : x > 170 ? 'dx cx' : 'dx'} ${is ? 'ora' : ''}`} style={{ left: `${x / 4}%`, top: `${(y / h) * 100}%` }}>
                  <button type="button" ref={is ? cur : undefined} className={`nodo ${ok || ex ? '' : 'chiuso'} ${s ? 'fatto' : ''} ${s >= 3 ? 'oro' : ''} ${ex ? 'esame' : ''}`} onClick={() => apri(l)} aria-label={`${l.n}${s ? `, livello ${s} di 3` : ok ? '' : ex ? ', puoi provarlo per saltare avanti' : ', da sbloccare'}`}>
                    <span className="nodo-f"><IconaLezione i={ok || ex ? l.icona : 'lucchetto'} /></span>{s > 0 && <span className="stelle">{[1, 2, 3].map((k) => <Icona key={k} n="stella" piena={k <= s} />)}</span>}{is && <Camillo className="nodo-cam" corona={end} />}</button>
                  <span className="nodo-n" aria-hidden="true" onClick={() => apri(l)}>{l.n}{is && <small>{s > 0 ? `Sali al livello ${Math.min(3, s + 1)}` : 'Tocca a te'}</small>}</span></li>;
              })}</ol>
            </section>
          );
        })}
        <section className="cam-cima l8">{end ? <><Camillo umore="festa" corona /><h2>Hai promosso.</h2><p>Adesso porta ogni lezione a tre stelle.</p></> : <><Pezzo p="wQ" /><h2>La promozione</h2><p>Un pedone che arriva fin qui diventa donna.</p></>}</section>
      </div>
      {via && <button type="button" className={`torna-qui ${via}`} onClick={() => cur.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}><Icona n="avanti" />La tua tappa</button>}
      <Dialogo open={Boolean(open)} onClose={() => setOpen(null)} title={open?.n ?? ''} className={`scheda ${mondoAperto ? `w-${mondoAperto.colore}` : ''}`} testa={mondoAperto && <div className="scheda-t"><Veduta n={mondoAperto.n} /><span className={`nodo-f ${libera ? '' : 'spento'}`}><IconaLezione i={libera ? open!.icona : 'lucchetto'} /></span></div>}>{open && <>
        <p>{libera ? (esame ? (sbloccata ? 'Dieci domande su tutto il mondo. Al terzo errore si ricomincia.' : 'Sai già queste cose? Supera l\'esame e salta avanti. Al terzo errore si ricomincia.') : lv === 0 ? 'Lezione nuova: si comincia dal primo livello.' : lv >= 3 ? 'Tre stelle: la padroneggi. Puoi ripassarla quando vuoi.' : `Livello ${lv} superato. Il ${lv + 1} è più difficile e ha meno aiuti.`) : 'Completa la lezione precedente per aprire questa, oppure supera l\'esame del mondo.'}</p>
        {libera && <div className="livelli" role="group" aria-label="Livello">{[1, 2, 3].map((k) => <button type="button" key={k} disabled={k > lv + 1} aria-pressed={k === lvl} onClick={() => setLvl(k)}><Icona n={k > lv + 1 ? 'lucchetto' : 'stella'} piena={k <= lv} /><b>Livello {k}</b><small>{k <= lv ? 'Superato' : k === lv + 1 ? 'Da fare' : 'Chiuso'}</small></button>)}</div>}
        {lv > 0 && <p className="nota">Precisione migliore: {st[open.id].best}%</p>}
        {libera ? <Tasto largo autoFocus onClick={() => go(`/lezione/${open.id}?l=${lvl}`)}>{lvl <= lv ? 'Ripassa' : esame ? 'Inizia l\'esame' : 'Inizia'}</Tasto> : <Tasto largo tono="chiaro" onClick={() => { setOpen(null); cur.current?.scrollIntoView({ block: 'center' }); }}>Vai alla tua tappa</Tasto>}</>}
      </Dialogo>
    </div>
  );
}
