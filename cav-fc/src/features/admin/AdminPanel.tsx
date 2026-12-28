import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MfaGate } from './MfaGate';
import { OverviewSection, UsersSection, PointsSection, ReportsSection, AuditSection } from './AdminSections';
import { PlayerClaimsSection } from './PlayerClaimsSection';
import { RoleRequestsSection } from './RoleRequestsSection';
import { PublicationSection } from './PublicationSection';
import { DeletionsSection } from './DeletionsSection';
import { FancamSwitch } from './FancamSwitch';
import './admin.css';

type Tab = 'overview' | 'users' | 'roles' | 'publication' | 'players' | 'points' | 'reports' | 'deletions' | 'fancam' | 'audit';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'overview', label: 'Panoramica' },
  { key: 'users', label: 'Utenti' },
  { key: 'roles', label: 'Ruoli' },
  { key: 'publication', label: 'Pubblicazione' },
  { key: 'players', label: 'Giocatori' },
  { key: 'points', label: 'Punti' },
  { key: 'reports', label: 'Segnalazioni' },
  { key: 'deletions', label: 'Eliminazioni' },
  { key: 'fancam', label: 'Fan-Cam' },
  { key: 'audit', label: 'Audit' },
];

export function AdminPanel({ client, onClose }: { client: SupabaseClient; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <section className="ad-wrap" aria-labelledby="ad-title">
      <header className="ad-row-main">
        <h2 id="ad-title" className="ad-sub">CONSOLE AMMINISTRATIVA</h2>
        <button type="button" className="ad-btn is-close" onClick={onClose}>Chiudi</button>
      </header>
      <MfaGate client={client}>
        <nav className="ad-tabs" aria-label="Sezioni amministrative">
          {TABS.map((t) => (
            <button key={t.key} type="button" className="ad-tab" aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>
        {tab === 'overview' && <OverviewSection client={client} />}
        {tab === 'users' && <UsersSection client={client} />}
        {tab === 'roles' && <RoleRequestsSection client={client} />}
        {tab === 'publication' && <PublicationSection client={client} />}
        {tab === 'players' && <PlayerClaimsSection client={client} />}
        {tab === 'points' && <PointsSection client={client} />}
        {tab === 'reports' && <ReportsSection client={client} />}
        {tab === 'deletions' && <DeletionsSection client={client} />}
        {tab === 'fancam' && <FancamSwitch client={client} />}
        {tab === 'audit' && <AuditSection client={client} />}
      </MfaGate>
    </section>
  );
}
