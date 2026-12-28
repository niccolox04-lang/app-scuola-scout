import { describe, expect, it } from 'vitest';
import { filterCommands, type Command } from '../src/features/shell/commands';

const mk = (id: string, label: string, group = 'Pagine', keywords = ''): Command => ({ id, label, group, keywords, run: () => undefined });
const list = [mk('a', 'Classifica', 'Pagine', 'punti posizione'), mk('b', 'Fanta-Cav', 'Pagine', 'fantacalcio squadra'), mk('c', 'Il mio spazio', 'Azioni', 'calendario')];

describe('palette comandi', () => {
  it('senza testo restituisce tutto', () => expect(filterCommands(list, '  ')).toHaveLength(3));
  it('ignora accenti e maiuscole', () => expect(filterCommands(list, 'CLASSIFICÀ').map((c) => c.id)).toEqual(['a']));
  it('cerca nelle parole chiave', () => expect(filterCommands(list, 'fantacalcio').map((c) => c.id)).toEqual(['b']));
  it('richiede tutte le parole', () => expect(filterCommands(list, 'mio calendario').map((c) => c.id)).toEqual(['c']));
  it('nessun risultato', () => expect(filterCommands(list, 'zzz')).toEqual([]));
});
