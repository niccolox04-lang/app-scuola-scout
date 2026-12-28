import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, useSignal } from '../../lib/contesto.tsx';
import { durata, plurale, quando, TEMPI, tempo, VARIANTI, variante } from '../../lib/formato.ts';
import { go, query } from '../../lib/rotta.ts';
import { rpc } from '../../lib/supabase.ts';
import type { Attesa, Card, Challenge, GameRow, Lobby, Variant } from '../../lib/tipi.ts';
import Scacchiera from '../../scacchiera/Scacchiera.tsx';
import { Avvisi } from '../../ui/Avvisi.tsx';
import { Camillo } from '../../ui/Camillo.tsx';
import { A, Caricamento, Dialogo, Giocatore, Guasto, Scelte, Tasto, Testata } from '../../ui/Comuni.tsx';
import { Icona, type NomeIcona } from '../../ui/Icona.tsx';
import { salvata } from './Solo.tsx';

const Porta = ({ to, i, t, s, c, onClick }: { to?: string; i: NomeIcona; t: string; s: string; c: string; onClick?: () => void }) => { const b = <><span className="attr-i"><Icona n={i} /></span><span><b>{t}</b><small>{s}</small></span></>; return to ? <A to={to} className={`attrezzo w-${c}`}>{b}</A> : <button type="button" className={`attrezzo w-${c}`} onClick={onClick}>{b}</button>; };
export const Partitina = ({ g }: { g: GameRow }) => <A to={g.status === 'active' ? `/partita/${g.id}` : `/analisi/online/${g.id}`} className={`partitina ${g.myTurn && g.status === 'active' ? 'tocca' : ''}`}><Scacchiera fen={g.fen} side={g.color} last={g.lastMove} coords={false} label="Posizione attuale" /><span><b>{g.opponent.nickname ?? 'Account eliminato'}</b><small>{tempo(g.tc)}{g.variant !== 'classica' && `, ${variante(g.variant)}`}</small>{g.status === 'active' ? <em>{g.myTurn ? `Tocca a te: ${durata(g.leftMs)}` : 'Tocca all\'avversario'}</em> : <em className={g.outcome ?? ''}>{g.outcome === 'win' ? 'Vinta' : g.outcome === 'loss' ? 'Persa' : 'Patta'}{g.delta ? ` (${g.delta > 0 ? '+' : '−'}${Math.abs(g.delta)})` : ''}</em>}</span></A>;
const dett = (c: Challenge) => [tempo(c.tc), c.variant !== 'classica' && variante(c.variant), c.rated ? 'vale per il punteggio' : 'amichevole', c.color === 'w' ? 'giochi col bianco' : c.color === 'b' ? 'giochi col nero' : null].filter(Boolean).join(', ');

const dettA = (a: Attesa) => [tempo(a.tc), a.variant !== 'classica' && variante(a.variant), a.rated ? 'vale per il punteggio' : 'amichevole'].filter(Boolean).join(', ');

export default function Gioca() {
  const { fail, toast, me } = useApp(); const [l, setL] = useState<Lobby | null>(null); const [err, setErr] = useState<string | null>(null);
  const [tc, setTc] = useState('10+0'); const [v, setV] = useState<Variant>('classica'); const [rated, setRated] = useState(true); const [cerca, setCerca] = useState<{ s: number } | null>(null); const [sfida, setSfida] = useState<string | null>(() => query().get('sfida')); const [aprisf, setAprisf] = useState(Boolean(query().get('sfida'))); const [tor, setTor] = useState(false); const on = useRef(false); const busy = useRef(false);
  const [att, setAtt] = useState<{ mine: Attesa | null; others: Attesa[] } | null>(null);
  const load = useCallback(() => { void rpc<{ mine: Attesa | null; others: Attesa[] }>('waiting').then(setAtt).catch(() => {}); return rpc<Lobby>('lobby').then((x) => { setL(x); setErr(null); }).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 15_000); return () => clearInterval(t); }, [load]);
  useSignal(useCallback(() => { void load(); }, [load]));
  const giorni = tc.endsWith('g');
  async function giornaliera(a: Attesa) {
    try { const r = await rpc<{ game?: string }>('find_opponent', { p_tc: a.tc, p_variant: a.variant, p_rated: a.rated }); if (r.game) go(`/partita/${r.game}`); else { toast('Sei in lista: appena c\'è l\'avversario giusto si comincia.'); void load(); } } catch (e) { fail(e); }
  }
  async function ping() {
    if (busy.current || !on.current) return; busy.current = true;
    try { const r = await rpc<{ game?: string; seconds?: number }>('find_opponent', { p_tc: tc, p_variant: v, p_rated: rated && v === 'classica' }); if (!on.current) { if (!r.game) void rpc('cancel_search'); } else if (r.game) { on.current = false; setCerca(null); go(`/partita/${r.game}`); } else if (giorni) { on.current = false; setCerca(null); toast('Appena qualcuno sceglie la stessa partita, si comincia. Puoi chiudere l\'app.'); void load(); } else setCerca({ s: r.seconds ?? 0 }); }
    catch (e) { on.current = false; setCerca(null); fail(e); } finally { busy.current = false; }
  }
  function start() { on.current = true; setCerca({ s: 0 }); void ping(); }
  function stop() { on.current = false; setCerca(null); void rpc('cancel_search').catch(() => {}); }
  useEffect(() => { if (!cerca) return; const t = setInterval(ping, 3000); return () => clearInterval(t); }, [Boolean(cerca)]);
  useEffect(() => () => { if (on.current) { on.current = false; void rpc('cancel_search').catch(() => {}); } }, []);
  const answer = (id: string, ok: boolean) => rpc<string | null>('answer_challenge', { p_id: id, p_accept: ok }).then((g) => { if (g) go(`/partita/${g}`); else void load(); }).catch((e) => { fail(e); void load(); });
  if (err && !l) return <Guasto testo={err} riprova={load} />; if (!l) return <Caricamento />;
  const mie = l.games; const s = salvata(); const live = mie.find((g) => g.category !== 'giorni');
  return <><Testata t="Gioca" s={l.online > 1 ? `${l.online} persone in linea adesso` : 'Nessun altro in linea? Con le partite a giorni ognuno muove quando può'} />
    {live && <A to={`/partita/${live.id}`} className="avviso">Hai una partita dal vivo aperta con {live.opponent.nickname}<span className="tasto t-menta">Rientra</span></A>}
    {l.incoming.length > 0 && <section className="blocco"><h2>Ti hanno sfidato</h2>{l.incoming.map((c) => <div key={c.id} className="riga foglio"><Giocatore c={c.from!} sub={dett(c)} /><span className="spazio" /><Tasto tono="menta" onClick={() => answer(c.id, true)}>Accetta</Tasto><Tasto tono="chiaro" onClick={() => answer(c.id, false)}>Rifiuta</Tasto></div>)}</section>}
    {att?.mine && <div className="riga foglio attesa"><Icona n="orologio" /><span><b>Cerco un avversario per te</b><br /><small>{dettA(att.mine)}. Puoi chiudere l'app: la partita parte da sola.</small></span><span className="spazio" /><Tasto tono="chiaro" onClick={() => rpc('cancel_search').then(load).catch(fail)}>Ritira</Tasto></div>}
    {att && att.others.length > 0 && !att.mine && <section className="blocco aspettano"><h2>Qualcuno ti aspetta</h2>{att.others.slice(0, 4).map((a) => <div key={`${a.tc}${a.variant}${a.rated}`} className="riga foglio"><span className="attr-i w-menta"><Icona n="calendario" /></span><span><b>{plurale(a.n!, 'persona cerca', 'persone cercano')} un avversario</b><br /><small>{dettA(a)}</small></span><span className="spazio" /><Tasto tono="menta" onClick={() => giornaliera(a)}>Gioca</Tasto></div>)}</section>}
    <div className="gioca-due"><section className="foglio cercatore"><h2>Gioca online</h2>
      <div className="campo"><span>Tempo</span><Scelte label="Tempo di gioco" className="griglia-t" value={tc} onChange={setTc} options={TEMPI.map((t) => ({ v: t.tc, t: t.label, s: t.hint }))} /></div>
      <div className="campo"><label htmlFor="var"><b>Variante</b></label><select id="var" value={v} onChange={(e) => setV(e.target.value as Variant)}>{VARIANTI.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</select><small>{VARIANTI.find((x) => x.id === v)!.d}</small></div>
      {v === 'classica' && <label className="spunta"><input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} /><span>Vale per il punteggio</span></label>}
      <Tasto largo icona="cerca" onClick={start}>Trova avversario</Tasto><Tasto largo tono="chiaro" icona="persone" onClick={() => { setSfida(null); setAprisf(true); }}>Sfida qualcuno</Tasto></section>
      <section className="colonna"><div className="attrezzi una"><Porta to="/gioca/personaggi" i="stella" c="viola" t="Personaggi" s="Dieci avversari, da Argo ad Atena" /><Porta to="/gioca/solo?contro=maestro" i="idea" c="indaco" t="Partita con Camillo" s="Gioca al tuo livello e commenta ogni mossa" /><Porta to="/gioca/su-misura" i="bacchetta" c="menta" t="Partita su misura" s="Descrivi l'avversario o il tema che vuoi" /><Porta to="/gioca/solo?contro=amico&colore=w" i="telefono" c="cielo" t="In due, stesso schermo" s="Con chi hai seduto accanto" /><Porta i="torneo" c="oro" t="Crea un torneo" s="Un'arena da 30, 60 o 90 minuti" onClick={() => setTor(true)} />{s && <Porta to={s.url} i="ripeti" c="rosa" t="Riprendi la partita" s={`${plurale(Math.ceil(s.moves.length / 2), 'mossa giocata', 'mosse giocate')}`} />}</div></section></div>
    {mie.filter((g) => g.category === 'giorni').length > 0 && <section className="blocco"><h2>Partite a giorni</h2><div className="partitine">{mie.filter((g) => g.category === 'giorni').map((g) => <Partitina key={g.id} g={g} />)}</div></section>}
    <div className="blocco"><Avvisi /></div>
    {l.tournaments.length > 0 && <section className="blocco"><h2>Tornei</h2>{l.tournaments.map((t) => { const now = Date.now(), a = +new Date(t.startsAt), b = +new Date(t.endsAt); return <A key={t.id} to={`/gioca/torneo/${t.id}`} className="riga foglio"><span className="attr-i w-oro"><Icona n="torneo" /></span><span><b>{t.name}</b><br /><small>{tempo(t.tc)}, {plurale(t.players, 'iscritto', 'iscritti')}</small></span><span className="spazio" /><span className={`etichetta ${now > a && now < b ? 'viva' : ''}`}>{now > b ? 'Finito' : now > a ? 'In corso' : quando(t.startsAt)}</span></A>; })}</section>}
    <section className="blocco"><h2>Bacheca delle sfide</h2>{l.board.length ? l.board.map((c) => <div key={c.id} className="riga foglio"><Giocatore c={c.from!} sub={dett(c)} /><span className="spazio" /><Tasto onClick={() => answer(c.id, true)}>Gioca</Tasto></div>) : <p className="nota">Nessuna sfida aperta. Lanciane una: resta qui finché qualcuno non la accetta.</p>}</section>
    {l.outgoing.length > 0 && <section className="blocco"><h2>Le tue sfide in attesa</h2>{l.outgoing.map((c) => <div key={c.id} className="riga foglio">{c.to ? <Giocatore c={c.to} sub={dett(c)} /> : <span><b>In bacheca</b><br /><small>{dett(c)}</small></span>}<span className="spazio" /><Tasto tono="chiaro" onClick={() => answer(c.id, false)}>Ritira</Tasto></div>)}</section>}
    <p className="centro"><A to="/gioca/storico" className="tasto t-testo">Partite finite</A></p>
    <Dialogo open={Boolean(cerca)} onClose={stop} title="Cerco un avversario"><div className="cerco"><Camillo umore="pensa" /><p role="status">{tempo(tc)}, {variante(v)}. {cerca && cerca.s > 20 ? 'Ci vuole un po\'. Allargo la ricerca a più punteggi.' : 'Tieni aperta questa pagina.'}</p>{cerca && cerca.s > 30 && <p className="nota">Non c'è nessuno adesso? Prova una partita a giorni, o lancia una sfida in bacheca.</p>}<Tasto tono="chiaro" onClick={stop}>Annulla</Tasto></div></Dialogo>
    <Sfida open={aprisf} onClose={() => setAprisf(false)} a={sfida} fatto={load} mio={me.nickname!} /><NuovoTorneo open={tor} onClose={() => setTor(false)} /></>;
}

function Sfida({ open, onClose, a, fatto, mio }: { open: boolean; onClose: () => void; a: string | null; fatto: () => void; mio: string }) {
  const { fail, toast } = useApp(); const [to, setTo] = useState<string | null>(a); const [q, setQ] = useState(''); const [l, setL] = useState<Card[]>([]); const [tc, setTc] = useState('1g'); const [v, setV] = useState<Variant>('classica'); const [rated, setRated] = useState(true); const [col, setCol] = useState<'w' | 'b' | 'r'>('r'); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setTo(a); }, [open, a]);
  useEffect(() => { if (!open || to) return; const t = setTimeout(() => rpc<Card[]>('search_players', { p_query: q }).then(setL).catch(() => {}), 250); return () => clearTimeout(t); }, [q, open, to]);
  async function send(n: string | null) { setBusy(true); try { await rpc('create_challenge', { p_nickname: n, p_tc: tc, p_variant: v, p_rated: rated, p_color: col }); toast(n ? `Sfida inviata a ${n}` : 'Sfida in bacheca'); fatto(); onClose(); } catch (e) { fail(e); } setBusy(false); }
  return <Dialogo open={open} onClose={onClose} title={to ? `Sfida ${to}` : 'Sfida qualcuno'}>{!to && <><label className="campo"><span>Cerca per nickname</span><input value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></label>{!q && l.length > 0 && <small>Avversari recenti</small>}<div className="trovati">{l.map((c) => <button type="button" key={c.id} onClick={() => setTo(c.nickname)}><Giocatore c={c} link={false} /></button>)}{q && !l.length && <p className="nota">Nessuno con questo nickname.{q.toLowerCase() === mio.toLowerCase() && ' Sei tu!'}</p>}</div></>}
    <div className="campo"><span>Tempo</span><Scelte label="Tempo" value={tc} onChange={setTc} options={TEMPI.map((t) => ({ v: t.tc, t: t.label }))} /></div><div className="campo"><label htmlFor="var2"><b>Variante</b></label><select id="var2" value={v} onChange={(e) => setV(e.target.value as Variant)}>{VARIANTI.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</select></div><div className="campo"><span>Il tuo colore</span><Scelte label="Il tuo colore" value={col} onChange={setCol} options={[{ v: 'w', t: 'Bianco' }, { v: 'r', t: 'A caso' }, { v: 'b', t: 'Nero' }]} /></div>{v === 'classica' && <label className="spunta"><input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} /><span>Vale per il punteggio</span></label>}
    {to ? <><Tasto largo attesa={busy} onClick={() => send(to)}>Invia la sfida</Tasto><Tasto tono="testo" onClick={() => setTo(null)}>Cambia avversario</Tasto></> : <Tasto largo tono="chiaro" attesa={busy} onClick={() => send(null)}>Lascia che risponda chiunque</Tasto>}</Dialogo>;
}
function NuovoTorneo({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { fail } = useApp(); const [tc, setTc] = useState('5+0'); const [min, setMin] = useState(60); const [tra, setTra] = useState(30); const [busy, setBusy] = useState(false);
  return <Dialogo open={open} onClose={onClose} title="Crea un torneo"><p>Per tutta la durata l'app abbina i giocatori liberi. 2 punti a vittoria, 1 a patta; dalla terza vittoria di fila valgono doppio.</p><div className="campo"><span>Tempo</span><Scelte label="Tempo" value={tc} onChange={setTc} options={[{ v: '3+2', t: '3 + 2' }, { v: '5+0', t: '5 min' }, { v: '10+0', t: '10 min' }]} /></div><div className="campo"><span>Durata</span><Scelte label="Durata" value={min} onChange={setMin} options={[30, 60, 90].map((n) => ({ v: n, t: `${n} min` }))} /></div><div className="campo"><span>Comincia</span><Scelte label="Inizio" value={tra} onChange={setTra} options={[{ v: 5, t: 'Tra 5 min' }, { v: 30, t: 'Tra mezz\'ora' }, { v: 120, t: 'Tra 2 ore' }, { v: 1440, t: 'Domani, a quest\'ora' }]} /></div><Tasto largo attesa={busy} onClick={async () => { setBusy(true); try { go(`/gioca/torneo/${await rpc<string>('create_tournament', { p_tc: tc, p_starts_in_min: tra, p_minutes: min })}`); } catch (e) { fail(e); setBusy(false); } }}>Crea il torneo</Tasto></Dialogo>;
}
