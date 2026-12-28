import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { createQuestion, fetchOpenQuestions, settleQuestion, type QuestionRow } from '../../services/predictionService';
import { issueCheckin, type CheckinToken } from '../../services/staffService';
import { MatchSelect } from './MatchSelect';
import { MatchOps } from './MatchOps';
import { LineupEditor } from './LineupEditor';
import { AttendanceAdmin } from './AttendanceAdmin';
import { RosterAdmin } from './RosterAdmin';
import { CallupsEditor } from '../team/CallupsEditor';
import { AnnouncementsSection } from '../team/AnnouncementsSection';
import { PollsSection } from '../polls/PollsSection';
import { MatchCalendar } from './MatchCalendar';
import './staff.css';

const ROTATION_MS = 60_000;

interface Props {
  client: SupabaseClient;
  isStaff: boolean;
  isAdmin: boolean;
  onClose: () => void;
}

type Area = 'matchday' | 'squad' | 'community';
const AREAS: Array<{ key: Area; label: string }> = [
  { key: 'matchday', label: 'Giorno partita' },
  { key: 'squad', label: 'Rosa e convocati' },
  { key: 'community', label: 'Comunità' },
];

export function StaffPanel({ client, isStaff, isAdmin, onClose }: Props) {
  const [area, setArea] = useState<Area>('matchday');
  // Cambia quando il calendario viene modificato: i selettori di partita si ricaricano
  const [calendar, setCalendar] = useState(0);
  return (
    <section className="sp-wrap" aria-labelledby="sp-title">
      <header className="sp-head">
        <h2 id="sp-title" className="sp-title">AREA GESTIONE</h2>
        <button type="button" className="sp-close is-close" onClick={onClose}>Chiudi</button>
      </header>
      <div className="ml-tabs sp-areas" role="group" aria-label="Sezioni di gestione">
        {AREAS.map((a) => (
          <button key={a.key} type="button" className="ml-tab" aria-pressed={area === a.key} onClick={() => setArea(a.key)}>{a.label}</button>
        ))}
      </div>
      {area === 'matchday' && isStaff && <MatchCalendar client={client} onChanged={() => setCalendar((n) => n + 1)} />}
      {area === 'matchday' && isStaff && <CheckinQr key={`qr-${calendar}`} client={client} />}
      {area === 'matchday' && isStaff && <MatchOps key={`ops-${calendar}`} client={client} />}
      {area === 'matchday' && isStaff && <AttendanceAdmin key={`att-${calendar}`} client={client} />}
      {area === 'squad' && isStaff && <CallupsEditor client={client} />}
      {area === 'squad' && isStaff && <LineupEditor client={client} />}
      {area === 'squad' && isStaff && <RosterAdmin client={client} />}
      {area === 'community' && isStaff && <AnnouncementsSection client={client} canPost canPostAll />}
      {area === 'community' && isStaff && <PollsSection client={client} canManage />}
      {area === 'community' && isStaff && <CreateQuestion client={client} />}
      {area === 'community' && isAdmin && <SettleQuestion client={client} />}
    </section>
  );
}

function CheckinQr({ client }: { client: SupabaseClient }) {
  const [matchId, setMatchId] = useState('');
  const [current, setCurrent] = useState<CheckinToken | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Rotazione automatica: un nuovo token ogni minuto finché la sezione è aperta
  useEffect(() => {
    if (!matchId) {
      setCurrent(null);
      return;
    }
    let active = true;
    const rotate = async () => {
      try {
        const t = await issueCheckin(client, matchId);
        if (active) {
          setCurrent(t);
          setError(null);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Generazione non riuscita');
      }
    };
    rotate();
    const id = window.setInterval(rotate, ROTATION_MS);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [client, matchId]);

  useEffect(() => {
    if (!current) {
      setQr(null);
      return;
    }
    const url = `${window.location.origin}/?t=${encodeURIComponent(current.token)}`;
    QRCode.toDataURL(url, { margin: 1, width: 280, color: { dark: '#090B10', light: '#F5F6F8' } })
      .then(setQr)
      .catch(() => setError('Impossibile disegnare il QR'));
  }, [current]);

  return (
    <div className="sp-block">
      <h3 className="sp-sub">Presenze</h3>
      <MatchSelect client={client} value={matchId} onChange={setMatchId} />
      {error && <p role="alert" className="sp-error">{error}</p>}
      {current && qr && (
        <div className="sp-qr">
          <img src={qr} alt="QR code per la registrazione della presenza" width={280} height={280} />
          <p className="sp-code" aria-label="Codice di backup">{current.code}</p>
          <p className="sp-meta">Si aggiorna ogni 60 secondi. Codice di backup da mostrare a voce o sulla proiezione.</p>
        </div>
      )}
    </div>
  );
}

function CreateQuestion({ client }: { client: SupabaseClient }) {
  const [matchId, setMatchId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [optionsText, setOptionsText] = useState('Cavour, Pareggio, Avversario');
  const [points, setPoints] = useState(15);
  const [closesAt, setClosesAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const options = optionsText.split(',').map((o) => o.trim()).filter(Boolean);
  const valid =
    matchId !== '' && prompt.trim().length >= 5 && options.length >= 2 && options.length <= 8 &&
    new Set(options).size === options.length && points >= 1 && points <= 100 && closesAt !== '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await createQuestion(client, {
        matchId,
        prompt: prompt.trim(),
        options,
        points,
        // datetime-local è interpretato nel fuso del browser (Europa/Roma per lo staff)
        closesAt: new Date(closesAt),
      });
      setMessage({ ok: true, text: 'Domanda pubblicata.' });
      setPrompt('');
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Creazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="sp-block" onSubmit={submit} noValidate>
      <h3 className="sp-sub">Nuova domanda di pronostico</h3>
      <MatchSelect client={client} value={matchId} onChange={setMatchId} />
      <input className="sp-input" placeholder="Domanda, es. Chi vincerà?" value={prompt}
        maxLength={200} onChange={(e) => setPrompt(e.target.value)} aria-label="Domanda" />
      <input className="sp-input" value={optionsText} onChange={(e) => setOptionsText(e.target.value)}
        aria-label="Opzioni separate da virgola" />
      <div className="sp-row">
        <input className="sp-input" type="number" min={1} max={100} value={points}
          onChange={(e) => setPoints(Number(e.target.value))} aria-label="Punti" />
        <input className="sp-input" type="datetime-local" value={closesAt}
          onChange={(e) => setClosesAt(e.target.value)} aria-label="Chiusura pronostici" />
      </div>
      <button type="submit" className="sp-submit" disabled={!valid || busy}>
        {busy ? 'PUBBLICAZIONE…' : 'PUBBLICA DOMANDA'}
      </button>
      {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'sp-ok' : 'sp-error'}>{message.text}</p>}
    </form>
  );
}

function SettleQuestion({ client }: { client: SupabaseClient }) {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [questionId, setQuestionId] = useState('');
  const [correct, setCorrect] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchOpenQuestions(client).then((rows) => setQuestions(rows.filter((q) => q.status === 'open')));
  }, [client]);

  const selected = questions.find((q) => q.questionId === questionId);
  const closed = selected ? Date.now() >= Date.parse(selected.closesAt) : false;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected || !correct || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const n = await settleQuestion(client, selected.questionId, correct);
      setMessage({ ok: true, text: `Risultato assegnato: ${n} pronostici corretti premiati.` });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Assegnazione non riuscita' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="sp-block" onSubmit={submit} noValidate>
      <h3 className="sp-sub">Assegna il risultato</h3>
      <select className="sp-input" value={questionId} aria-label="Domanda"
        onChange={(e) => { setQuestionId(e.target.value); setCorrect(''); }}>
        <option value="">Scegli la domanda</option>
        {questions.map((q) => <option key={q.questionId} value={q.questionId}>{q.prompt}</option>)}
      </select>
      {selected && (
        <select className="sp-input" value={correct} aria-label="Risposta corretta"
          onChange={(e) => setCorrect(e.target.value)}>
          <option value="">Risposta corretta</option>
          {selected.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      {selected && !closed && (
        <p className="sp-meta">La domanda non è ancora chiusa: il risultato si può assegnare solo dopo la chiusura.</p>
      )}
      <button type="submit" className="sp-submit" disabled={!selected || !correct || !closed || busy}>
        ASSEGNA RISULTATO
      </button>
      {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'sp-ok' : 'sp-error'}>{message.text}</p>}
    </form>
  );
}
