import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signOut } from '../../services/authService';

export const IDLE_LIMIT_MS = 30 * 60 * 1000;
export const IDLE_WARN_MS = 60 * 1000;

export type IdleState = 'active' | 'warning' | 'expired';
export function idleState(now: number, lastActivity: number, limit = IDLE_LIMIT_MS, warn = IDLE_WARN_MS): IdleState {
  const idle = now - lastActivity;
  return idle >= limit ? 'expired' : idle >= limit - warn ? 'warning' : 'active';
}

// Protegge i computer condivisi della scuola: dopo 30 minuti senza attività chiude la sessione, con un minuto di preavviso.
export function IdleGuard({ client }: { client: SupabaseClient }) {
  const last = useRef(Date.now());
  const [state, setState] = useState<IdleState>('active');

  useEffect(() => {
    const mark = () => { if (idleState(Date.now(), last.current) !== 'warning') last.current = Date.now(); };
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const timer = setInterval(() => {
      const s = idleState(Date.now(), last.current);
      setState(s);
      if (s === 'expired') { clearInterval(timer); void signOut(client); }
    }, 5000);
    return () => { events.forEach((e) => window.removeEventListener(e, mark)); clearInterval(timer); };
  }, [client]);

  if (state !== 'warning') return null;
  return (
    <div className="idle-backdrop">
      <div className="idle-box" role="alertdialog" aria-modal="true" aria-labelledby="idle-t">
        <h2 id="idle-t">Sei ancora qui?</h2>
        <p>Per proteggere il tuo account, tra meno di un minuto verrai disconnesso per inattività.</p>
        <button type="button" className="sp-submit" autoFocus onClick={() => { last.current = Date.now(); setState('active'); }}>RESTA CONNESSO</button>
      </div>
    </div>
  );
}
