import { describe, expect, it } from 'vitest';
import { playMove, type Variant } from '../supabase/functions/_shared/rules.ts';
import { buildTask } from '../supabase/functions/coach/handler.ts';
import { parseJson } from '../supabase/functions/coach/providers.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const run = (moves: string, variant: Variant = 'classica', fenStart = START) => { const done: string[] = []; let checks = { w: 0, b: 0 }; let last = null; for (const u of moves.split(' ')) { last = playMove({ fenStart, moves: done, variant, checks }, u); if (!last) return null; done.push(u); checks = last.checks; } return last; };

describe('regole sul server', () => {
  it('matto, stallo, ripetizione, materiale', () => {
    expect(run('f2f3 e7e5 g2g4 d8h4')?.end).toEqual({ result: '0-1', reason: 'matto' });
    expect(run('d1f7', 'classica', '7k/8/6K1/8/8/8/8/3Q4 w - - 0 1')?.end).toBeUndefined();
    expect(run('f1f7', 'classica', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1')?.end).toEqual({ result: '1/2-1/2', reason: 'stallo' });
    expect(run('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8')?.end?.reason).toBe('ripetizione');
    expect(run('e1e2', 'classica', '4k3/8/8/8/8/8/4p3/4K3 w - - 0 1')?.end?.reason).toBe('materiale');
  });
  it('rifiuta mosse illegali, formati strani e mosse dopo la fine', () => { for (const u of ['e2e5', 'e7e5', 'zz', 'e2e4; drop']) expect(run(u)).toBeNull(); expect(run('f2f3 e7e5 g2g4 d8h4 a2a3')).toBeNull(); });
  it('varianti', () => {
    expect(run('e3d4', 'collina', '4k3/8/8/8/8/4K3/8/8 w - - 0 1')?.end).toEqual({ result: '1-0', reason: 'collina' });
    expect(run('a2a3 a7a6', 'collina', '4k3/p7/8/8/3K4/8/P7/8 w - - 0 1')).toBeNull();
    expect(run('e2e4 e7e5 d1h5 b8c6 h5f7 e8f7 f1c4 d7d5 c4d5', 'tre-scacchi')?.end?.reason).toBe('tre-scacchi');
  });
  it('promozione', () => { expect(run('c7c8n', 'classica', '8/2P3k1/8/8/8/8/8/4K3 w - - 0 1')?.san).toBe('c8=N'); expect(run('c7c8', 'classica', '8/2P3k1/8/8/8/8/8/4K3 w - - 0 1')).toBeNull(); });
});
describe('allenatore IA', () => {
  it('legge JSON anche se circondato da testo', () => { expect(parseJson('<think>{x}</think>Ecco:\n```json\n{"testo":"ok"}\n```')).toEqual({ testo: 'ok' }); expect(parseJson('niente')).toBeNull(); });
  it('accetta solo risposte complete e valide', () => {
    const c = buildTask({ task: 'custom', question: 'finali di torre', options: ['partita-libera', 'finale-torre'] });
    expect(c.check({ partenza: 'finale-torre', forza: 9999, colore: 'x', stile: 'boh', motivo: 'Perché sì.' })).toEqual({ start: 'finale-torre', force: 2400, color: 'r', style: 'equilibrato', why: 'Perché sì.' });
    expect(c.check({ partenza: 'inventata', forza: 1000, motivo: 'x' })).toBeNull();
    const p = buildTask({ task: 'plan', stats: [], options: ['a'] }); expect(p.check({ giorni: Array(7).fill({ attivita: 'a', perche: 'b' }) })).toBeTruthy(); expect(p.check({ giorni: Array(6).fill({ attivita: 'a', perche: 'b' }) })).toBeNull();
  });
  it('rifiuta posizioni e richieste non valide', () => { expect(() => buildTask({ task: 'chat', fen: 'x', question: 'ciao' })).toThrow('Posizione'); expect(() => buildTask({ task: 'boh' })).toThrow(); });
});
