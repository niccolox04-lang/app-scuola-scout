import { describe, expect, it } from 'vitest';
import { builderFrom, changeModule, cost, emptyBuilder, problems, slotsFor, suggest, toDraft } from '../src/features/fantasy/squad';
import type { PoolPlayer, Role, Season } from '../src/services/fantasyService';

const season: Season = { id: 's', name: 'Inverno', format: 5, bench_size: 2, budget: 60, captain_multiplier: 2, transfers_per_window: 2, modules: ['1-2-1', '2-1-1'] };
const p = (id: string, role: Role, price: number, points = 0): PoolPlayer =>
  ({ player_id: id, name: id, number: 1, role, price, available: true, note: null, points });
const pool = [p('g', 'GK', 8), p('d1', 'DEF', 8), p('d2', 'DEF', 14), p('m1', 'MID', 8), p('m2', 'MID', 9), p('m3', 'MID', 20), p('f1', 'FWD', 10, 12), p('f2', 'FWD', 30)];

describe('rosa virtuale', () => {
  it('il modulo determina i posti per ruolo', () => {
    expect(slotsFor('2-3-1')).toEqual(['GK', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD']);
  });

  it('la formazione guidata è completa, nel budget e senza doppioni', () => {
    const b = suggest({ ...emptyBuilder(season), name: 'Prova' }, season, pool)!;
    expect(problems(b, season, pool, null)).toEqual([]);
    expect(cost(b, pool, null)).toBeLessThanOrEqual(60);
    const d = toDraft(b);
    expect(d.starters).toHaveLength(5);
    expect(new Set([...d.starters, ...d.bench]).size).toBe(d.starters.length + d.bench.length);
  });

  it('se mancano giocatori di un ruolo non inventa nulla', () => {
    expect(suggest(emptyBuilder(season), season, pool.filter((x) => x.role !== 'GK'))).toBeNull();
  });

  it('cambiando modulo conserva chi ha ancora posto e ricorda il prezzo pagato', () => {
    const team = { name: 'T', hidden: false, module: '1-2-1', starters: ['g', 'd1', 'm1', 'm2', 'f1'], bench: ['d2'], captain: 'm1', vice: 'f1', prices: { g: 5 }, gone: [] };
    const b = builderFrom(season, team, pool);
    expect(b.slots).toEqual(['g', 'd1', 'm1', 'm2', 'f1']);
    const c = changeModule(b, '2-1-1', pool);
    expect(c.slots).toEqual(['g', 'd1', null, 'm1', 'f1']);
    expect(cost(b, pool, team)).toBe(5 + 8 + 8 + 9 + 10 + 14);
    expect(problems(c, season, pool, team)).toContain('Mancano 1 titolari.');
  });
});
