import { useState } from 'react';
import { MONDI } from '../contenuti/cammino.ts';
import { useApp } from '../lib/contesto.tsx';
import { setPrefs, usePrefs } from '../lib/preferenze.ts';
import { rpc } from '../lib/supabase.ts';
import { suona } from '../lib/suoni.ts';
import Scacchiera from '../scacchiera/Scacchiera.tsx';
import { A, Dialogo, Scelte, Tasto, Testata } from '../ui/Comuni.tsx';
import { Avvisi } from '../ui/Avvisi.tsx';
import { CampoAvatar, CampoClasse, CampoNick, useNick } from './Benvenuto.tsx';

export default function Impostazioni() {
  const { me, refresh, fail, toast, signOut } = useApp(); const pr = usePrefs();
  const [nick, setNick] = useState(me.nickname!); const [piece, setPiece] = useState(me.piece); const [color, setColor] = useState(me.color); const [staff, setStaff] = useState(me.staff); const [year, setYear] = useState(me.year); const [sec, setSec] = useState(me.section); const [goal, setGoal] = useState(me.goal); const [rank, setRank] = useState(me.inRankings); const [start, setStart] = useState(me.startWorld); const [busy, setBusy] = useState(false); const [del, setDel] = useState(false); const [word, setWord] = useState(''); const st = useNick(nick, me.nickname);
  async function save() { setBusy(true); try { await rpc('save_profile', { p_nickname: nick, p_year: year, p_section: sec, p_staff: staff, p_piece: piece, p_color: color, p_goal: goal, p_start_world: start, p_in_rankings: rank, p_accept_privacy: true }); await refresh(); toast('Modifiche salvate'); } catch (e) { fail(e); } setBusy(false); }
  async function scarica() { try { const d = await rpc('export_my_data'); const u = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = u; a.download = 'cav-scacchi-i-miei-dati.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); } catch (e) { fail(e); } }
  async function elimina() { setBusy(true); try { await rpc('delete_my_account', { p_confirm: 'ELIMINA' }); await signOut(); } catch (e) { fail(e); setBusy(false); } }
  return <><Testata t="Impostazioni" indietro="/profilo" />
    <section className="foglio colonna blocco"><h2>Il tuo profilo</h2><CampoNick v={nick} set={setNick} st={st} /><CampoAvatar {...{ piece, setPiece, color, setColor }} /><CampoClasse {...{ staff, setStaff, year, setYear, sec, setSec }} />
      <div className="campo"><span>Obiettivo del giorno</span><Scelte label="Obiettivo del giorno" value={goal} onChange={setGoal} options={[20, 40, 60, 100].map((v) => ({ v, t: `${v} punti` }))} /></div>
      <div className="campo"><label htmlFor="mondo"><b>Il Cammino è aperto fino a</b></label><select id="mondo" value={start} onChange={(e) => setStart(+e.target.value)}>{MONDI.filter((m) => m.n <= 5 || m.n === me.startWorld).map((m) => <option key={m.n} value={m.n}>{m.t}</option>)}</select></div>
      <label className="spunta"><input type="checkbox" checked={rank} onChange={(e) => setRank(e.target.checked)} /><span>Mostrami nelle classifiche</span></label>
      <Tasto attesa={busy && !del} disabled={st !== 'ok' || (!staff && (!year || !sec))} onClick={save}>Salva</Tasto></section>
    <section className="foglio colonna blocco"><h2>Aspetto e suoni</h2><p className="nota">Valgono solo su questo dispositivo.</p>
      <div className="campo"><span>Tema</span><Scelte label="Tema" value={pr.tema} onChange={(tema) => setPrefs({ tema })} options={[{ v: 'auto', t: 'Automatico' }, { v: 'chiaro', t: 'Chiaro' }, { v: 'scuro', t: 'Scuro' }]} /></div>
      <div className="campo"><span>Scacchiera</span><div className="imp-sc"><Scelte label="Scacchiera" value={pr.scacchiera} onChange={(scacchiera) => setPrefs({ scacchiera })} options={[{ v: 'indaco', t: 'Indaco' }, { v: 'legno', t: 'Legno' }, { v: 'bosco', t: 'Bosco' }, { v: 'carta', t: 'Carta' }]} /><Scacchiera fen="r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3" label="Anteprima della scacchiera" /></div></div>
      <label className="spunta"><input type="checkbox" checked={pr.suoni} onChange={(e) => { setPrefs({ suoni: e.target.checked }); if (e.target.checked) suona('giusto'); }} /><span>Suoni</span></label><label className="spunta"><input type="checkbox" checked={pr.mosse} onChange={(e) => setPrefs({ mosse: e.target.checked })} /><span>Mostra dove può andare un pezzo</span></label><label className="spunta"><input type="checkbox" checked={pr.coordinate} onChange={(e) => setPrefs({ coordinate: e.target.checked })} /><span>Lettere e numeri sul bordo</span></label></section>
    <div className="blocco"><Avvisi sempre /></div>
    <section className="foglio colonna blocco"><h2>I tuoi dati</h2><p>Puoi scaricare tutto quello che l'app conserva su di te, oppure cancellarlo.</p><div className="fila"><Tasto tono="chiaro" icona="scarica" onClick={scarica}>Scarica i miei dati</Tasto><A to="/privacy" className="tasto t-testo">Informativa sulla privacy</A></div><div><Tasto tono="rosa" icona="cestino" onClick={() => setDel(true)}>Elimina l'account</Tasto></div></section>
    <Dialogo open={del} onClose={() => { setDel(false); setWord(''); }} title="Eliminare l'account?"><p>Perdi per sempre progressi, punteggi e traguardi. Le partite restano nell'archivio dei tuoi avversari senza il tuo nome.</p><label className="campo"><span>Scrivi ELIMINA per confermare</span><input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" /></label><Tasto tono="rosa" attesa={busy} disabled={word !== 'ELIMINA'} onClick={elimina}>Elimina per sempre</Tasto></Dialogo></>;
}
