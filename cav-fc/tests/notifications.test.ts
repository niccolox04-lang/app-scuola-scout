import { describe, expect, it, vi } from 'vitest';
import { toNotification, toPreferences } from '../src/services/notificationService';
import { badgeText } from '../src/features/notifications/labels';
import { executeAccountDeletion } from '../src/services/accountService';
import { matchDraftError } from '../src/features/staff/matchDraft';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('notifiche', () => {
  it('senza preferenze salvate le email restano spente', () => {
    expect(toPreferences(undefined)).toEqual({
      inappAnnouncements: true, inappCallups: true,
      emailAnnouncements: false, emailCallups: false, emailDecisions: false,
    });
  });
  it('converte la riga del database', () => {
    expect(toNotification({ id: 'a', kind: 'callup', title: 't', body: null, created_at: 'x', is_read: false }))
      .toMatchObject({ kind: 'callup', body: '', isRead: false });
  });
  it('il contatore si ferma a 99+', () => {
    expect([badgeText(0), badgeText(3), badgeText(150)]).toEqual([null, '3', '99+']);
  });
});

describe('eliminazione account (console)', () => {
  const request = { id: 'r', nickname: 'n', classLabel: null, requestedAt: 'x', photoPaths: ['p/a.jpg'] };
  const fake = (removeError: string | null) => {
    const remove = vi.fn().mockResolvedValue({ error: removeError ? { message: removeError } : null });
    const rpc = vi.fn().mockResolvedValue({ error: null });
    return { client: { storage: { from: () => ({ remove }) }, rpc } as unknown as SupabaseClient, remove, rpc };
  };

  it('senza la parola di conferma non tocca nulla', async () => {
    const f = fake(null);
    await expect(executeAccountDeletion(f.client, request, 'no')).rejects.toThrow(/ELIMINA/);
    expect(f.remove).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it('se le foto non si rimuovono l’account non viene eliminato', async () => {
    const f = fake('rete');
    await expect(executeAccountDeletion(f.client, request, 'ELIMINA')).rejects.toThrow(/Fotografie/);
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it('prima le foto, poi il database', async () => {
    const f = fake(null);
    await executeAccountDeletion(f.client, request, 'ELIMINA');
    expect(f.remove).toHaveBeenCalledWith(['p/a.jpg']);
    expect(f.rpc).toHaveBeenCalledWith('admin_execute_account_deletion', { p_request: 'r', p_confirm: 'ELIMINA' });
  });
});

describe('nuova partita', () => {
  const ok = { opponent: 'Mamiani', competition: 'Torneo', kickoff: '2030-01-01T15:00', venue: '' };
  it('accetta una bozza completa e segnala gli errori', () => {
    expect(matchDraftError(ok)).toBeNull();
    expect(matchDraftError({ ...ok, opponent: ' ' })).toMatch(/avversario/);
    expect(matchDraftError({ ...ok, kickoff: '2000-01-01T10:00' })).toMatch(/futuro/);
  });
});
