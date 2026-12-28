import fs from 'node:fs';
import { Chess } from 'chess.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { aperta, LEZIONI, MONDI, prossima, type Step } from '../src/contenuti/cammino.ts';
import { minimo, mosse } from '../src/contenuti/geometria.ts';
import { APERTURE, FINALI } from '../src/contenuti/repertorio.ts';
import { TEMI, type Puzzle } from '../src/contenuti/temi.ts';
import { fromUci } from '../supabase/functions/_shared/rules.ts';

beforeAll(() => { globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public${u}`, 'utf8'))) as typeof fetch; });

function check(s: Step, where: string) {
  if (s.k === 'mossa') {
    const g = new Chess(s.fen); if (s.pre) g.move(fromUci(s.pre));
    expect(g.turn(), where).toBe(s.side); const start = g.fen();
    for (const u of s.alt ?? []) expect(() => new Chess(start).move(fromUci(u)), `${where} alt ${u}`).not.toThrow();
    s.line.forEach((u, i) => { expect(() => g.move(fromUci(u)), `${where} ${s.q} ${u}`).not.toThrow(); if (i === 0 && s.any === 'matto') expect(g.isCheckmate(), `${where} ${s.q}`).toBe(true); if (i === 0 && s.any === 'scacco') expect(g.isCheck(), `${where} ${s.q}`).toBe(true); });
    expect(s.line.length % 2, `${where} ${s.q}: finisce chi si allena`).toBe(1);
  }
  if (s.k === 'scelta') { expect(s.ok, `${where} ${s.q}`).toBeGreaterThanOrEqual(0); expect(new Set(s.opt).size).toBe(s.opt.length); expect(s.why.length).toBeGreaterThan(5); }
  if (s.k === 'casa') { expect(s.ok.length, where).toBeGreaterThan(0); s.ok.forEach((q) => expect(q).toMatch(/^[a-h][1-8]$/)); }
  if (s.k === 'raccogli') expect(minimo(s.p, s.from, s.stelle, s.muri), where).toBe(s.min);
  if (s.k === 'gioca') expect(() => new Chess(s.fen)).not.toThrow();
  if ('fen' in s && s.fen && s.k !== 'mossa') expect(() => new Chess(s.fen!, { skipValidation: true })).not.toThrow();
}

describe('il Cammino', () => {
  it('ogni lezione, a ogni livello, ha passi validi', async () => {
    for (const l of LEZIONI) for (const lv of [1, 2, 3] as const) for (let k = 0; k < 4; k++) {
      const st = await l.build(lv); const where = `${l.id} liv.${lv}`;
      expect(st.length, where).toBeGreaterThanOrEqual(l.icona === 'bandiera' ? 2 : 5);
      expect(l.id).toMatch(/^t[2-8]-[a-z0-9-]{2,30}$/); st.forEach((s) => check(s, where));
      if (l.id.endsWith('-esame')) expect(st, where).toHaveLength(10);
    }
  }, 60_000);
  it('nessun identificativo doppio', () => { expect(new Set(LEZIONI.map((l) => l.id)).size).toBe(LEZIONI.length); expect(MONDI.map((m) => m.n)).toEqual([2, 3, 4, 5, 6, 7, 8]); });
  it('si sblocca una lezione alla volta', () => {
    expect(aperta('t2-scacchiera', {}, 2)).toBe(true); expect(aperta('t2-torre', {}, 2)).toBe(false);
    expect(aperta('t2-torre', { 't2-scacchiera': { level: 1, best: 80 } }, 2)).toBe(true);
    expect(aperta('t3-cattura', {}, 2)).toBe(false); expect(aperta('t3-cattura', {}, 3)).toBe(true); expect(aperta('t2-esame', {}, 3)).toBe(true);
    expect(prossima({}, 4).id).toBe('t4-pezzo-indifeso');
  });
});
describe('movimento dei pezzi', () => {
  it('conta le mosse giuste', () => { expect(mosse('n', 'a1').sort()).toEqual(['b3', 'c2']); expect(mosse('q', 'd4')).toHaveLength(27); expect(mosse('r', 'a1', ['a3'])).toHaveLength(8); expect(minimo('n', 'a1', ['b3', 'c5'])).toBe(2); });
});
describe('tattiche e repertorio', () => {
  it('tutte le tattiche sono legali e i matti sono matti', () => {
    let n = 0;
    for (const t of TEMI) for (const [id, fen, mv, r] of JSON.parse(fs.readFileSync(`public/dati/tattiche/${t.id}.json`, 'utf8')) as Puzzle[]) {
      const g = new Chess(fen); const m = mv.split(' '); m.forEach((u) => g.move(fromUci(u)));
      if (t.id.startsWith('matto')) expect(g.isCheckmate(), id).toBe(true);
      expect(m.length % 2, id).toBe(0); expect(r).toBeGreaterThan(300); expect(id).toMatch(/^[A-Za-z0-9]{5}$/); n++;
    }
    expect(n).toBeGreaterThan(6000);
  }, 60_000);
  it('aperture e finali', () => { for (const a of APERTURE) { const g = new Chess(); a.m.forEach(([s]) => g.move(s)); } expect(FINALI).toHaveLength(7); FINALI.forEach((f) => new Chess(f.f)); });
});
