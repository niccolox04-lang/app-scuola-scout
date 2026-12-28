import { lazy, Suspense, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { touchLastSeen, type Profile } from '../../services/profileService';
import { fetchUpcomingMatches, type UpcomingMatch } from '../../services/footballService';
import { fetchMyPoints, fetchMyRank } from '../../services/gameService';
import { fetchMyRoles } from '../../services/staffService';
import { MatchCard } from '../football/MatchCard';
import { NextMatchHero } from '../football/NextMatchHero';
import { PredictPanel } from '../predict/PredictPanel';
import { CheckInPanel } from '../checkin/CheckInPanel';
import { RoleRequestPanel } from '../roles/RoleRequestPanel';
import { CaptainPanel } from '../captain/CaptainPanel';
import { MyCallups } from '../team/MyCallups';
import { AnnouncementsSection } from '../team/AnnouncementsSection';
import { permissionsFor } from '../auth/permissions';
import { PlayerArea } from '../player/PlayerArea';
import { MatchesList } from '../matches/MatchesList';
import { MatchDetail } from '../matches/MatchDetail';
import { Roster } from '../team/Roster';
import { CountUp } from './CountUp';
import { LiveBanner } from './LiveBanner';
import { AwardsPanel } from '../space/AwardsPanel';
import { SpacePanel } from '../space/SpacePanel';
import { Leaderboard } from '../ranking/Leaderboard';
import { NavBar, type NavKey } from '../shell/NavBar';
import { IdleGuard } from '../auth/idle';
import { CommandPalette } from '../shell/CommandPalette';
import type { Command } from '../shell/commands';
import { Brand } from '../shell/Brand';
import { PollsSection } from '../polls/PollsSection';
import { LegalLinks } from '../legal/LegalLinks';
import { NotificationsPanel } from '../notifications/NotificationsPanel';
import { AccountPanel } from '../account/AccountPanel';
import { badgeText } from '../notifications/labels';
import { fetchUnreadCount } from '../../services/notificationService';
import '../notifications/notifications.css';
import '../tour/tour.css';
import { HomeActions, ACTION_ICONS, type HomeAction } from './HomeActions';
import { TourDialog } from '../tour/TourDialog';
import { memberSteps } from '../tour/tourSteps';
import { useTour } from '../tour/useTour';
import * as authService from '../../services/authService';
import './dashboard.css';

// Le aree riservate si scaricano solo quando servono
const FantasyHub = lazy(() => import('../fantasy/FantasyHub').then((m) => ({ default: m.FantasyHub })));
const StaffPanel = lazy(() => import('../staff/StaffPanel').then((m) => ({ default: m.StaffPanel })));
const AdminPanel = lazy(() => import('../admin/AdminPanel').then((m) => ({ default: m.AdminPanel })));

interface Data {
  points: number;
  rank: number | null;
  matches: UpcomingMatch[];
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: Data }
  | { status: 'error'; message: string };

type View = NavKey | 'checkin' | 'staff' | 'match' | 'admin' | 'player' | 'roles' | 'captain' | 'notifications' | 'account' | 'space';

export function Dashboard({
  client,
  profile,
  initialToken,
  onProfileChanged,
}: {
  client: SupabaseClient;
  profile: Profile;
  initialToken: string | null;
  onProfileChanged?: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [roles, setRoles] = useState<string[]>([]);
  const [view, setView] = useState<View>(initialToken ? 'checkin' : 'home');
  const [matchId, setMatchId] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [clubTab, setClubTab] = useState<'team' | 'board' | 'awards'>('team');
  const tour = useTour('cavfc.tour.member');

  // Il contatore si aggiorna tornando alla Home. Un errore qui non blocca l'app.
  useEffect(() => {
    if (view !== 'home') return;
    let active = true;
    fetchUnreadCount(client).then((n) => { if (active) setUnread(n); }).catch(() => undefined);
    return () => { active = false; };
  }, [client, view]);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    Promise.all([fetchMyPoints(client), fetchMyRank(client), fetchUpcomingMatches(client, 5)])
      .then(([points, rank, matches]) => {
        if (active) setState({ status: 'ready', data: { points, rank, matches } });
      })
      .catch((err: unknown) => {
        if (active) setState({ status: 'error', message: err instanceof Error ? err.message : 'Errore sconosciuto' });
      });
    return () => { active = false; };
  }, [client, attempt]);

  useEffect(() => {
    fetchMyRoles(client).then(setRoles).catch(() => setRoles([]));
  }, [client]);

  // Aggiorna l'ultimo accesso (usato dalla console admin). Un errore qui non blocca l'app.
  useEffect(() => {
    touchLastSeen(client).catch(() => undefined);
  }, [client]);

  // La visibilità della gestione è solo di interfaccia: ogni funzione verifica il ruolo nel database.
  const { isAdmin, isStaff, isCaptain } = permissionsFor(roles);

  function closeToHome() {
    window.history.replaceState({}, '', '/');
    setView('home');
  }

  function openMatch(id: string) {
    setMatchId(id);
    setView('match');
  }

  const navActive: NavKey =
    view === 'match' ? 'matches'
      : view === 'matches' || view === 'fantasy' || view === 'ranking' || view === 'club' ? view
        : 'home';

  const go = (v: View) => () => setView(v);
  const commands: Command[] = [
    { id: 'home', group: 'Pagine', label: 'Home', run: go('home') },
    { id: 'matches', group: 'Pagine', label: 'Partite', keywords: 'calendario live risultati', run: go('matches') },
    { id: 'fantasy', group: 'Pagine', label: 'Fanta-Cav', keywords: 'fantacalcio squadra leghe formazione', run: go('fantasy') },
    { id: 'ranking', group: 'Pagine', label: 'Classifica', keywords: 'punti posizione', run: go('ranking') },
    { id: 'club', group: 'Pagine', label: 'Club', keywords: 'squadra bacheca premi annunci sondaggi', run: go('club') },
    { id: 'checkin', group: 'Azioni', label: 'Check-in partita', keywords: 'presenza qr', run: go('checkin') },
    { id: 'player', group: 'Azioni', label: 'Area giocatore', run: go('player') },
    { id: 'space', group: 'Azioni', label: 'Il mio spazio', keywords: 'calendario statistiche riconoscimenti', run: go('space') },
    { id: 'notifications', group: 'Azioni', label: 'Notifiche', run: go('notifications') },
    { id: 'account', group: 'Azioni', label: 'Il mio account', keywords: 'profilo privacy', run: go('account') },
    { id: 'tour', group: 'Aiuto', label: 'Come funziona', keywords: 'guida tutorial', run: () => { setView('home'); tour.show(); } },
    ...(isStaff ? [{ id: 'staff', group: 'Gestione', label: 'Gestione partite', keywords: 'staff eventi formazione', run: go('staff') }] : []),
    ...(isAdmin ? [{ id: 'admin', group: 'Gestione', label: 'Console admin', run: go('admin') }] : []),
  ];

  let content;
  if (view === 'checkin') {
    content = <CheckInPanel client={client} initialToken={initialToken} onClose={closeToHome} />;
  } else if (view === 'staff') {
    content = <StaffPanel client={client} isStaff={isStaff} isAdmin={isAdmin} onClose={() => setView('home')} />;
  } else if (view === 'player') {
    content = (
      <>
        <div className="db-back"><button type="button" className="sp-close is-back" onClick={() => setView('home')}>Home</button></div>
        <PlayerArea client={client} />
      </>
    );
  } else if (view === 'roles') {
    content = <RoleRequestPanel client={client} roles={roles} onClose={() => setView('home')} />;
  } else if (view === 'captain') {
    content = <CaptainPanel client={client} onClose={() => setView('home')} />;
  } else if (view === 'notifications') {
    content = <NotificationsPanel client={client} onClose={() => setView('home')} onSettings={() => setView('account')} />;
  } else if (view === 'account') {
    content = <AccountPanel client={client} onClose={() => setView('home')} onDeletionRequested={() => onProfileChanged?.()} />;
  } else if (view === 'admin') {
    content = <AdminPanel client={client} onClose={() => setView('home')} />;
  } else if (view === 'match' && matchId) {
    content = <MatchDetail client={client} matchId={matchId} onBack={() => setView('matches')} onGoto={(t) => setView(t === 'fantasy' ? 'fantasy' : 'home')} />;
  } else if (view === 'matches') {
    content = <MatchesList client={client} onOpen={openMatch} />;
  } else if (view === 'space') {
    content = <SpacePanel client={client} onClose={() => setView('home')} onTour={() => { setView('home'); tour.show(); }} />;
  } else if (view === 'fantasy') {
    content = <Suspense fallback={<div className="ml-skeleton" aria-busy="true" />}><FantasyHub client={client} /></Suspense>;
  } else if (view === 'ranking') {
    content = <Leaderboard client={client} myNickname={profile.nickname} />;
  } else if (view === 'club') {
    content = (
      <>
        <h1 className="db-title">Club</h1>
        <div className="ml-tabs" role="group" aria-label="Sezioni del club">
          <button type="button" className="ml-tab" aria-pressed={clubTab === 'team'} onClick={() => setClubTab('team')}>Squadra</button>
          <button type="button" className="ml-tab" aria-pressed={clubTab === 'board'} onClick={() => setClubTab('board')}>Bacheca</button>
          <button type="button" className="ml-tab" aria-pressed={clubTab === 'awards'} onClick={() => setClubTab('awards')}>Premi</button>
        </div>
        {clubTab === 'team' ? <Roster client={client} /> : clubTab === 'awards' ? <AwardsPanel client={client} /> : (
          <>
            <AnnouncementsSection client={client} canPost={false} canPostAll={false} />
            <PollsSection client={client} canManage={isStaff} />
          </>
        )}
      </>
    );
  } else {
    const classLabel = profile.classYear && profile.classSection ? `${profile.classYear}${profile.classSection}` : '—';
    const personal: HomeAction[] = [
      { key: 'checkin', hero: true, tone: 'red', icon: ACTION_ICONS.checkin, title: 'Registra presenza', desc: 'QR o codice al campo: fai punti', onClick: () => setView('checkin') },
      { key: 'fantasy', tone: 'green', icon: ACTION_ICONS.roles, title: 'Fanta-Cav', desc: 'Costruisci la tua squadra e sfida la scuola', onClick: () => setView('fantasy') },
      { key: 'player', tone: 'gold', icon: ACTION_ICONS.player, title: 'Area giocatore', desc: 'Scendi in campo e cura il tuo profilo', onClick: () => setView('player') },
      ...(!isAdmin ? [{ key: 'roles', tone: 'violet', icon: ACTION_ICONS.roles, title: 'Il mio ruolo', desc: 'Candidati come coach o capitano', onClick: () => setView('roles') } as HomeAction] : []),
      { key: 'space', tone: 'blue', icon: ACTION_ICONS.account, title: 'Il mio spazio', desc: 'Calendario, statistiche e guida', onClick: () => setView('space') },
      { key: 'account', tone: 'slate', icon: ACTION_ICONS.account, title: 'Il mio account', desc: 'Preferenze, consensi e dati', onClick: () => setView('account') },
    ];
    const management: HomeAction[] = [
      ...(isCaptain && !isStaff ? [{ key: 'captain', tone: 'blue', icon: ACTION_ICONS.captain, title: 'Area capitano', desc: 'Convocazioni e messaggi alla squadra', onClick: () => setView('captain') } as HomeAction] : []),
      ...(isStaff ? [{ key: 'staff', tone: 'green', icon: ACTION_ICONS.staff, title: 'Area gestione', desc: 'Partite, rosa, presenze e risultati', onClick: () => setView('staff') } as HomeAction] : []),
      ...(isAdmin ? [{ key: 'admin', tone: 'violet', icon: ACTION_ICONS.admin, title: 'Console admin', desc: 'Utenti, ruoli e moderazione', onClick: () => setView('admin') } as HomeAction] : []),
    ];
    const next = state.status === 'ready' ? state.data.matches[0] : undefined;
    const liveNow = state.status === 'ready' ? state.data.matches.find((m) => m.status === 'live' || m.status === 'half_time') : undefined;
    content = (
      <>
        <div className="db-topbar">
          <div className="db-brand"><Brand size={36} /></div>
          <div className="db-head-actions">
            <button type="button" className="db-bell" onClick={() => setView('notifications')}
              aria-label={unread > 0 ? `Notifiche, ${unread} da leggere` : 'Notifiche'}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7" />
                <path d="M10 20a2 2 0 0 0 4 0" />
              </svg>
              {badgeText(unread) && <span className="db-badge" aria-hidden="true">{badgeText(unread)}</span>}
            </button>
            <button type="button" className="db-search" onClick={() => window.dispatchEvent(new Event('cavfc:palette'))} aria-label="Cerca e vai a… (Ctrl+K)">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
            </button>
            <button type="button" className="db-logout" onClick={() => authService.signOut(client)}>Esci</button>
          </div>
        </div>

        <header className="db-head">
          <div className="db-who">
            <span className="db-avatar" aria-hidden="true">{(profile.nickname ?? '?').charAt(0)}</span>
            <div>
              <p className="db-kicker">Classe {classLabel}</p>
              <h1 className="db-title">Ciao, {profile.nickname}</h1>
            </div>
          </div>
        </header>

        {liveNow && <LiveBanner match={liveNow} onOpen={() => openMatch(liveNow.id)} />}

        <div className="db-home">
          {next && <NextMatchHero match={next} onOpen={() => openMatch(next.id)} />}

          <div className="db-side">
            <section className="db-trophy" aria-label="Il tuo profilo">
              <div className="db-stat">
                <span className="db-stat-label">Punti</span>
                <span className="db-stat-value">{state.status === 'ready' ? <CountUp value={state.data.points} /> : '…'}</span>
              </div>
              <div className="db-stat">
                <span className="db-stat-label">Posizione</span>
                <span className="db-stat-value">
                  {state.status === 'ready' ? (state.data.rank !== null ? `#${state.data.rank}` : '—') : '…'}
                </span>
              </div>
            </section>
            <HomeActions label="Azioni rapide" actions={personal} />
            <HomeActions label="Gestione" title="Gestione" actions={management} />
            <button type="button" className="tr-open" onClick={tour.show}>? Come funziona</button>
          </div>

          <div className="db-main">
            <MyCallups client={client} />

            <section className="db-section" aria-labelledby="db-predict">
              <h2 id="db-predict" className="db-section-title">Pronostici</h2>
              <PredictPanel client={client} />
            </section>

            <section className="db-section" aria-labelledby="db-next">
              <h2 id="db-next" className="db-section-title">Prossime partite</h2>

              {state.status === 'loading' && <div className="db-skeleton" aria-busy="true" aria-label="Caricamento partite" />}

              {state.status === 'error' && (
                <div role="alert" className="db-error">
                  <p>Impossibile caricare i dati: {state.message}</p>
                  <button type="button" className="sp-close" onClick={() => setAttempt((n) => n + 1)}>Riprova</button>
                </div>
              )}

              {state.status === 'ready' && state.data.matches.length === 0 && (
                <p className="db-note">Nessuna partita in programma al momento.</p>
              )}

              {state.status === 'ready' && state.data.matches.length > 0 && (
                <div className="db-matches">
                  {state.data.matches.map((m) => <MatchCard key={m.id} match={m} onOpen={() => openMatch(m.id)} />)}
                </div>
              )}
            </section>
          </div>
        </div>

        <LegalLinks />
        {tour.open && <TourDialog steps={memberSteps(profile.nickname ?? 'tifoso', { isAdmin, isStaff, isCaptain })} onClose={tour.close} />}
      </>
    );
  }

  return (
    <div className="app-main-frame">
      <main className={view === 'home' ? 'db-wrap db-wrap--home' : 'db-wrap'}>
        <Suspense fallback={<div className="db-skeleton" aria-busy="true" aria-label="Caricamento" />}>{content}</Suspense>
      </main>
      <NavBar active={navActive} onChange={(k) => setView(k)} />
      <CommandPalette commands={commands} />
      <IdleGuard client={client} />
    </div>
  );
}
