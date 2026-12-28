import { describe, expect, it } from 'vitest';
import { permissionsFor } from '../src/features/auth/permissions';

describe('permissionsFor', () => {
  it('tifoso o giocatore senza ruoli: nessun privilegio', () => {
    const p = permissionsFor([]);
    expect(p.isStaff).toBe(false);
    expect(p.canCallUp).toBe(false);
    expect(p.canPostToAll).toBe(false);
  });

  it('capitano: convoca e comunica alla squadra, ma non è staff', () => {
    const p = permissionsFor(['captain']);
    expect(p.isCaptain).toBe(true);
    expect(p.canCallUp).toBe(true);
    expect(p.isStaff).toBe(false);
    expect(p.canPostToAll).toBe(false);
    expect(p.isAdmin).toBe(false);
  });

  it('coach: staff e comunicazioni a tutti, non admin', () => {
    const p = permissionsFor(['coach']);
    expect(p.isStaff).toBe(true);
    expect(p.canCallUp).toBe(true);
    expect(p.canPostToAll).toBe(true);
    expect(p.isAdmin).toBe(false);
  });

  it('admin: ha tutte le capacità', () => {
    const p = permissionsFor(['admin']);
    expect(p.isAdmin).toBe(true);
    expect(p.isStaff).toBe(true);
    expect(p.canCallUp).toBe(true);
  });

  it('il vecchio nome team_manager non concede nulla', () => {
    const p = permissionsFor(['team_manager', 'member']);
    expect(p.isStaff).toBe(false);
    expect(p.canCallUp).toBe(false);
  });
});
