import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { saveTeam, type FantasyState, type PoolPlayer, type Role } from '../../services/fantasyService';
import { ROLE_LABEL, ROLE_SHORT, builderFrom, changeModule, chosen, cost, emptyBuilder, priceOf, problems, slotsFor, suggest, toDraft, type Builder } from './squad';

type Target = { area: 'slots' | 'bench'; index: number };

export function TeamBuilder({ client, state, onSaved }: { client: SupabaseClient; state: FantasyState; onSaved: () => Promise<void> }) {
  const season = state.season!;
  const pool = state.pool ?? [];
  const team = state.team ?? null;
  const [b, setB] = useState<Builder>(() => (team ? builderFrom(season, team, pool) : emptyBuilder(season)));
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const roles = slotsFor(b.module);
  const spent = cost(b, pool, team);
  const issues = problems(b, season, pool, team);
  const byId = (id: string | null) => pool.find((p) => p.player_id === id) ?? null;
  const step = chosen(b).length === 0 ? 1 : b.slots.some((s) => !s) ? 2 : !b.captain || !b.vice ? 3 : 4;

  function put(id: string | null) {
    if (!target) return;
    const list = [...b[target.area]];
    list[target.index] = id;
    const next = { ...b, [target.area]: list };
    if (!next.slots.includes(next.captain)) next.captain = '';
    if (!next.slots.includes(next.vice)) next.vice = '';
    setB(next);
    setTarget(null);
  }

  function guided() {
    const s = suggest(b, season, pool);
    if (!s) setMsg({ ok: false, text: 'Non ci sono ancora abbastanza giocatori per questo modulo.' });
    else { setB(s); setMsg({ ok: true, text: 'Proposta pronta: controllala, cambia quello che vuoi e salva.' }); }
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await saveTeam(client, toDraft(b));
      setMsg({ ok: true, text: 'Squadra salvata.' });
      await onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Salvataggio non riuscito' });
    } finally {
      setBusy(false);
    }
  }

  function slot(area: Target['area'], index: number, role: Role | null) {
    const id = b[area][index];
    const p = byId(id);
    const active = target?.area === area && target.index === index;
    return (
      <button key={`${area}-${index}`} type="button" aria-pressed={active}
        className={`fx-slot${p ? ' is-filled' : ''}${role ? ` role-${role}` : ''}`}
        onClick={() => setTarget(active ? null : { area, index })}>
        <span className="fx-shirt">{p ? p.number ?? '·' : '+'}</span>
        <span className="fx-name">{p ? p.name : role ? ROLE_LABEL[role] : 'Riserva'}</span>
        <span className="fx-meta">{p ? `${ROLE_SHORT[p.role]} · ${priceOf(p.player_id, pool, team)} cr` : 'Scegli'}</span>
        {id && id === b.captain && <span className="fx-badge">C</span>}
        {id && id === b.vice && <span className="fx-badge fx-badge--vice">V</span>}
      </button>
    );
  }

  const wanted: Role | null = target?.area === 'slots' ? roles[target.index] : null;
  const options: PoolPlayer[] = target
    ? pool.filter((p) => (wanted === null || p.role === wanted) && !chosen(b).includes(p.player_id))
    : [];

  return (
    <div className="fx-builder">
      <ol className="fx-steps" aria-label="Passaggi">
        {['Modulo', 'Titolari', 'Capitano', 'Salva'].map((label, i) => (
          <li key={label} aria-current={step === i + 1 ? 'step' : undefined}>{label}</li>
        ))}
      </ol>
      {team && team.gone.length > 0 && <p className="ml-error" role="status">Un tuo giocatore non partecipa più: sostituiscilo (non conta come trasferimento).</p>}

      <div className="fx-controls">
        <label>Nome squadra
          <input className="sp-input" value={b.name} maxLength={30} onChange={(e) => setB({ ...b, name: e.target.value })} />
        </label>
        <label>Modulo
          <select className="sp-input" value={b.module} onChange={(e) => { setB(changeModule(b, e.target.value, pool)); setTarget(null); }}>
            {season.modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        {!team && <button type="button" className="sp-close fx-guided" onClick={guided}>Sono nuovo: componi per me</button>}
      </div>

      <div className="fx-budget">
        <span>Crediti spesi <strong>{spent}</strong> / {season.budget}</span>
        <progress max={season.budget} value={Math.min(spent, season.budget)} className={spent > season.budget ? 'is-over' : undefined} aria-label="Budget usato" />
      </div>

      <div className="fx-pitch">
        {(['FWD', 'MID', 'DEF', 'GK'] as Role[]).map((role) => (
          <div key={role} className="fx-line">{roles.map((r, i) => (r === role ? slot('slots', i, r) : null))}</div>
        ))}
      </div>

      {season.bench_size > 0 && (
        <>
          <h3 className="md-sub">Panchina</h3>
          <p className="fx-note">Se un titolare non gioca, entra la prima riserva dello stesso ruolo che ha giocato.</p>
          <div className="fx-line fx-line--bench">{b.bench.map((_, i) => slot('bench', i, null))}</div>
        </>
      )}

      {target && (
        <div className="fx-picker" role="region" aria-label="Scegli il giocatore">
          <div className="fx-picker-head">
            <h3 className="md-sub">{wanted ? ROLE_LABEL[wanted] : 'Riserva'}</h3>
            <button type="button" className="sp-close is-close" onClick={() => setTarget(null)}>Chiudi</button>
          </div>
          {b[target.area][target.index] && <button type="button" className="sp-close is-danger" onClick={() => put(null)}>Togli dalla squadra</button>}
          {options.length === 0 && <p className="ml-empty">Nessun altro giocatore disponibile per questo posto.</p>}
          <ul>
            {options.map((p) => (
              <li key={p.player_id}>
                <button type="button" className="fx-option" disabled={!p.available && !team?.prices[p.player_id]} onClick={() => put(p.player_id)}>
                  <span><strong>{p.name}</strong><small>{ROLE_LABEL[p.role]} · {p.points} punti{!p.available ? ' · indisponibile' : ''}{p.note ? ` · ${p.note}` : ''}</small></span>
                  <span className="fx-price">{priceOf(p.player_id, pool, team)} cr</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="fx-controls">
        {(['captain', 'vice'] as const).map((key) => (
          <label key={key}>{key === 'captain' ? `Capitano (punti ×${season.captain_multiplier})` : 'Vice (se il capitano non gioca)'}
            <select className="sp-input" value={b[key]} onChange={(e) => setB({ ...b, [key]: e.target.value })}>
              <option value="">Scegli</option>
              {b.slots.filter((id): id is string => !!id).map((id) => <option key={id} value={id}>{byId(id)?.name}</option>)}
            </select>
          </label>
        ))}
      </div>

      {issues.length > 0 && <ul className="fx-issues">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
      <button type="button" className="sp-submit" disabled={busy || issues.length > 0} onClick={save}>{busy ? 'SALVO…' : 'SALVA LA SQUADRA'}</button>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'sp-ok' : 'sp-error'}>{msg.text}</p>}
    </div>
  );
}
