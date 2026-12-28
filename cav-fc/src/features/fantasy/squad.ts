// Regole della rosa virtuale lato interfaccia. Il database ricontrolla tutto: qui servono
// a guidare chi compone la squadra e a non fargli scoprire gli errori solo al salvataggio.
import type { FantasyTeam, PoolPlayer, Role, Season, TeamDraft } from '../../services/fantasyService';

export const ROLE_LABEL: Record<Role, string> = { GK: 'Portiere', DEF: 'Difensore', MID: 'Centrocampista', FWD: 'Attaccante' };
export const ROLE_SHORT: Record<Role, string> = { GK: 'POR', DEF: 'DIF', MID: 'CEN', FWD: 'ATT' };
export const RULE_LABEL: Record<string, string> = {
  played: 'Scende in campo', goal: 'Gol su azione', assist: 'Assist', penalty_goal: 'Rigore segnato',
  penalty_missed: 'Rigore sbagliato', penalty_saved: 'Rigore parato', own_goal: 'Autogol', yellow: 'Ammonizione',
  red: 'Espulsione', win: 'Vittoria (se ha giocato)', draw: 'Pareggio (se ha giocato)',
  clean_sheet: 'Porta inviolata (portiere e difensori)', mvp: 'Migliore in campo votato dal pubblico',
  adjustment: 'Correzione dello staff',
};

export function slotsFor(module: string): Role[] {
  const [d, m, f] = module.split('-').map(Number);
  return ['GK', ...Array<Role>(d).fill('DEF'), ...Array<Role>(m).fill('MID'), ...Array<Role>(f).fill('FWD')];
}

export interface Builder {
  name: string;
  module: string;
  slots: Array<string | null>; // allineati a slotsFor(module)
  bench: Array<string | null>;
  captain: string;
  vice: string;
}

export function emptyBuilder(season: Season): Builder {
  const module = season.modules[0];
  return { name: '', module, slots: slotsFor(module).map(() => null), bench: Array(season.bench_size).fill(null), captain: '', vice: '' };
}

function fill(module: string, ids: string[], pool: PoolPlayer[]): Array<string | null> {
  const left = [...ids];
  return slotsFor(module).map((role) => {
    const i = left.findIndex((id) => pool.find((p) => p.player_id === id)?.role === role);
    return i < 0 ? null : left.splice(i, 1)[0];
  });
}

export function builderFrom(season: Season, team: FantasyTeam, pool: PoolPlayer[]): Builder {
  const module = season.modules.includes(team.module) ? team.module : season.modules[0];
  const known = new Set(pool.map((p) => p.player_id));
  const slots = fill(module, team.starters.filter((id) => known.has(id)), pool);
  const bench = Array.from({ length: season.bench_size }, (_, i) => team.bench.filter((id) => known.has(id))[i] ?? null);
  return {
    name: team.name, module, slots, bench,
    captain: slots.includes(team.captain) ? team.captain : '',
    vice: slots.includes(team.vice) ? team.vice : '',
  };
}

// Cambiando modulo si conservano i giocatori che trovano ancora un posto del loro ruolo.
export function changeModule(b: Builder, module: string, pool: PoolPlayer[]): Builder {
  const slots = fill(module, b.slots.filter((id): id is string => id !== null), pool);
  return { ...b, module, slots, captain: slots.includes(b.captain) ? b.captain : '', vice: slots.includes(b.vice) ? b.vice : '' };
}

export const chosen = (b: Builder): string[] => [...b.slots, ...b.bench].filter((id): id is string => !!id);

// Chi è già in squadra conserva il prezzo pagato.
export function priceOf(id: string, pool: PoolPlayer[], team: FantasyTeam | null | undefined): number {
  return team?.prices[id] ?? pool.find((p) => p.player_id === id)?.price ?? 0;
}
export const cost = (b: Builder, pool: PoolPlayer[], team: FantasyTeam | null | undefined) =>
  chosen(b).reduce((sum, id) => sum + priceOf(id, pool, team), 0);

export function problems(b: Builder, season: Season, pool: PoolPlayer[], team: FantasyTeam | null | undefined): string[] {
  const out: string[] = [];
  if (b.name.trim().length < 3) out.push('Dai un nome alla squadra (almeno 3 caratteri).');
  const empty = b.slots.filter((id) => !id).length;
  if (empty > 0) out.push(`Mancano ${empty} titolari.`);
  const spent = cost(b, pool, team);
  if (spent > season.budget) out.push(`Hai superato il budget di ${spent - season.budget} crediti.`);
  if (!b.captain) out.push('Scegli il capitano.');
  if (!b.vice) out.push('Scegli il vice capitano.');
  if (b.captain && b.captain === b.vice) out.push('Capitano e vice devono essere diversi.');
  return out;
}

export function toDraft(b: Builder): TeamDraft {
  return {
    name: b.name, module: b.module, captain: b.captain, vice: b.vice,
    starters: b.slots.filter((id): id is string => !!id),
    bench: b.bench.filter((id): id is string => !!id),
  };
}

// Formazione guidata per chi inizia: riempie ogni ruolo con i più economici disponibili,
// poi usa i crediti avanzati per migliorare i titolari. Restituisce null se la rosa non basta.
export function suggest(b: Builder, season: Season, pool: PoolPlayer[]): Builder | null {
  const free = pool.filter((p) => p.available).sort((x, y) => x.price - y.price || y.points - x.points);
  const used = new Set<string>();
  const take = (role: Role) => {
    const p = free.find((c) => !used.has(c.player_id) && c.role === role);
    if (p) used.add(p.player_id);
    return p ?? null;
  };
  const roles = slotsFor(b.module);
  const picks = roles.map((role) => take(role));
  if (picks.some((p) => p === null)) return null;
  const slots = picks as PoolPlayer[];
  const bench: PoolPlayer[] = [];
  for (const role of ['DEF', 'MID', 'FWD', 'GK'] as Role[]) {
    if (bench.length >= season.bench_size) break;
    const p = take(role);
    if (p) bench.push(p);
  }
  let spent = [...slots, ...bench].reduce((s, p) => s + p.price, 0);
  while (spent > season.budget && bench.length > 0) {
    const out = bench.pop()!;
    used.delete(out.player_id);
    spent -= out.price;
  }
  if (spent > season.budget) return null;
  for (let i = slots.length - 1; i >= 0; i--) {
    const current = slots[i];
    const better = [...free].reverse().find((c) => !used.has(c.player_id) && c.role === roles[i]
      && c.price > current.price && spent - current.price + c.price <= season.budget);
    if (better) {
      used.delete(current.player_id);
      used.add(better.player_id);
      spent += better.price - current.price;
      slots[i] = better;
    }
  }
  const ranked = [...slots].sort((x, y) => y.points - x.points || y.price - x.price);
  return {
    ...b,
    slots: slots.map((p) => p.player_id),
    bench: Array.from({ length: season.bench_size }, (_, i) => bench[i]?.player_id ?? null),
    captain: ranked[0].player_id,
    vice: ranked[1].player_id,
  };
}
