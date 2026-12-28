import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import { AuthScreen } from '../../src/features/auth/AuthScreen';
import { StaffPanel } from '../../src/features/staff/StaffPanel';
import { MatchDetail } from '../../src/features/matches/MatchDetail';
import { Roster } from '../../src/features/team/Roster';
import { PlayerArea } from '../../src/features/player/PlayerArea';
import { AdminPanel } from '../../src/features/admin/AdminPanel';
import '../../src/features/dashboard/dashboard.css';
import { Dashboard } from '../../src/features/dashboard/Dashboard';
import { RoleRequestPanel } from '../../src/features/roles/RoleRequestPanel';
import { RoleRequestsSection } from '../../src/features/admin/RoleRequestsSection';
import { PublicationSection } from '../../src/features/admin/PublicationSection';
import { CaptainPanel } from '../../src/features/captain/CaptainPanel';
import { CallupsEditor } from '../../src/features/team/CallupsEditor';
import { MyCallups } from '../../src/features/team/MyCallups';
import { AnnouncementsSection } from '../../src/features/team/AnnouncementsSection';
import { PhotoManager } from '../../src/features/player/PhotoManager';
import { DeletionPendingScreen } from '../../src/features/account/DeletionPendingScreen';
import '../../src/styles/global.css';
import '../../src/styles/app.css';
import '../../src/styles/theme.css';
import './qa.css';

type Row = Record<string, any>;
const calls: Array<{ as: string; name: string; args: any }> = [];
(window as any).__calls = calls;
const uuid = () => crypto.randomUUID();
const err = (message: string) => ({ data: null, error: { message } });

// ---- backend simulato (replica i vincoli noti delle funzioni reali) ----
const db = {
  roles: { fan: [] as string[], player: [] as string[], captain: ['captain'], coach: ['coach'], admin: ['admin'] } as Record<string, string[]>,
  requests: [] as Row[],
  players: [
    { id: 'p-fan', name: 'Marco Rossi', number: 7, role: 'MID', linked: 'player' },
    { id: 'p-cap', name: 'Luca Bianchi', number: 10, role: 'FWD', linked: 'captain' },
    { id: 'p-3', name: 'Dario Verdi', number: 4, role: 'DEF', linked: null },
  ] as Row[],
  match: { id: 'm1', competition: 'Torneo', kickoff_at: new Date(Date.now() + 2 * 864e5).toISOString(), predictions_close_at: new Date(Date.now() + 864e5).toISOString(), venue: 'Campo A', status: 'scheduled', home_name: 'Cavour', away_name: 'Rivale', home_score: null, away_score: null, is_derby: false, is_cavour_home: true },
  callups: [] as Row[],
  announcements: [] as Row[],
  allow: { 'p-fan': false, 'p-cap': true } as Record<string, boolean>,
  polls: [{ id: 'q1', question: 'Quale colore per la seconda maglia?', closes_at: new Date(Date.now() + 3 * 864e5).toISOString(), is_open: true, options: [{ id: 'o1', label: 'Bianca', votes: 14 }, { id: 'o2', label: 'Nera', votes: 23 }] }] as Row[],
  voted: {} as Record<string, string>,
  photoPath: null as string | null,
  consent: true,
  notifications: [
    { id: 'n1', kind: 'callup', title: 'Sei nella lista dei convocati', body: 'Cavour – Rivale, 08/12 ore 15:00. Conferma la tua presenza.', created_at: new Date().toISOString(), is_read: false },
    { id: 'n2', kind: 'announcement', title: 'Allenamento spostato', body: 'Domani ci vediamo alle 16 al campo B.', created_at: new Date(Date.now() - 36e5).toISOString(), is_read: false },
    { id: 'n3', kind: 'decision', title: 'Pubblicazione del profilo autorizzata', body: 'Ora puoi decidere se pubblicare la tua scheda.', created_at: new Date(Date.now() - 864e5).toISOString(), is_read: true },
  ] as Row[],
  prefs: { inapp_announcements: true, inapp_callups: true, email_announcements: false, email_callups: false, email_decisions: false } as Row,
  consents: [] as Row[],
  deletions: [{ id: 'd1', nickname: 'uscente', class_label: '3B', requested_at: new Date().toISOString(), photo_paths: ['p-3/foto.jpg'] }] as Row[],
  storage: [] as string[],
};
(window as any).__db = db;
if (new URLSearchParams(location.search).get('live')) { db.match.status = 'live'; (db.match as any).home_score = 1; (db.match as any).away_score = 0; }
const nick: Record<string, string> = { fan: 'tifoso', player: 'marco', captain: 'capitan', coach: 'coach', admin: 'admin' };

function handle(as: string, name: string, a: any): { data: any; error: any } {
  const roles = db.roles[as];
  const isAdmin = roles.includes('admin'), isCoach = roles.includes('coach'), isCap = roles.includes('captain');
  const staff = isAdmin || isCoach, canCall = staff || isCap;
  const myPlayer = db.players.find((p) => p.linked === as);
  switch (name) {
    case 'my_roles': return { data: roles, error: null };
    case 'my_points': return { data: 12, error: null };
    case 'my_rank': return { data: 3, error: null };
    case 'touch_last_seen': return { data: null, error: null };
    case 'leaderboard': return { data: [['Freccia',86],['capitan',71],['x',54],['Muro_3B',40],['Lampo',22]].map(([n, pts], i) => ({ pos: i + 1, nickname: n, class_year: 4, class_section: 'A', points: pts })), error: null };
    case 'open_questions': return { data: [], error: null };
    case 'list_polls': return { data: db.polls.map((p) => ({ ...p, my_option: db.voted[p.id] ?? null, results_visible: !!db.voted[p.id] || staff, options: p.options.map((o: Row) => ({ ...o, votes: db.voted[p.id] || staff ? o.votes : null })) })), error: null };
    case 'cast_poll_vote': { db.voted[a.p_poll] = a.p_option; db.polls.find((p) => p.id === a.p_poll)!.options.find((o: Row) => o.id === a.p_option).votes++; return { data: null, error: null }; }
    case 'create_poll': if (!staff) return err('Operazione riservata allo staff'); db.polls.unshift({ id: uuid(), question: a.p_question, closes_at: a.p_closes_at, is_open: true, options: a.p_options.map((l: string) => ({ id: uuid(), label: l, votes: 0 })) }); return { data: uuid(), error: null };
    case 'match_detail': return { data: [{ ...db.match, status: 'finished', home_score: 3, away_score: 1, kickoff_at: new Date(Date.now() - 864e5).toISOString() }], error: null };
    case 'match_timeline': return { data: [{ minute: 12, kind: 'goal', player_name: 'Luca Bianchi' }, { minute: 34, kind: 'yellow', player_name: 'Giocatore #4' }, { minute: 58, kind: 'goal', player_name: 'Marco Rossi' }, { minute: 71, kind: 'own_goal', player_name: null }], error: null };
    case 'mvp_results': return { data: [{ player_id: 'p-cap', display_name: 'Luca Bianchi', player_name: 'Luca Bianchi', votes: 18 }, { player_id: 'p-fan', player_name: 'Marco Rossi', votes: 9 }], error: null };
    case 'my_mvp_vote': return { data: null, error: null };
    case 'match_lineup': return { data: db.players.map((p) => ({ player_id: p.id, display_name: p.name, shirt_number: p.number })), error: null };
    case 'roster': return { data: db.players.map((p) => ({ player_id: p.id, display_name: p.name, shirt_number: p.number, role: p.role, bio: 'Corre fino al novantesimo.', photo_path: null })), error: null };
    case 'season_stats': return { data: { team: { played: 8, won: 5, drawn: 1, lost: 2, goals_for: 19, goals_against: 11 }, players: [{ player_id: 'p-cap', name: 'Luca Bianchi', shirt_number: 10, appearances: 8, goals: 9, yellow: 1, red: 0 }, { player_id: 'p-fan', name: 'Marco Rossi', shirt_number: 7, appearances: 7, goals: 4, yellow: 2, red: 0 }, { player_id: 'p-3', name: 'Dario Verdi', shirt_number: 4, appearances: 8, goals: 1, yellow: 3, red: 1 }] }, error: null };
    case 'my_player_state': return { data: [{ intent: 'player', claim_status: 'approved', linked: true, claim_note: null }], error: null };
    case 'get_my_player_profile': return { data: [{ player_id: 'p-fan', display_name: 'Marco Rossi', shirt_number: 7, role: 'MID', sports_name: 'Marco', is_published: false, photo_consent: false }], error: null };
    case 'admin_overview': return { data: [{ users_total: 214, active_7d: 131, predictions_total: 890, attendances_total: 342, matches_finished: 8, open_reports: 1 }], error: null };
    case 'upcoming_matches': return { data: [db.match], error: null };
    case 'my_profile': return { data: { nickname: nick[as], class_year: 4, class_section: 'A', account_status: 'active' }, error: null };
    case 'request_role': {
      if (String(a.p_motivation).trim().length < 10) return err('Scrivi una motivazione di almeno 10 caratteri');
      if (roles.includes(a.p_role)) return err('Hai già questo ruolo');
      if (db.requests.some((r) => r.who === as && r.role === a.p_role && r.status === 'pending')) return err('Hai già una richiesta in attesa per questo ruolo');
      if (a.p_role === 'captain' && !myPlayer) return err('Il capitano deve essere un giocatore riconosciuto dallo staff');
      const r = { id: uuid(), who: as, role: a.p_role, status: 'pending', motivation: String(a.p_motivation).trim(), requested_at: new Date().toISOString(), decided_at: null, decision_note: null };
      db.requests.push(r); return { data: r.id, error: null };
    }
    case 'my_role_requests': return { data: db.requests.filter((r) => r.who === as).slice().reverse(), error: null };
    case 'withdraw_role_request': { const r = db.requests.find((x) => x.id === a.p_request && x.who === as && x.status === 'pending'); if (!r) return err('Richiesta non trovata o già decisa'); r.status = 'withdrawn'; r.decided_at = new Date().toISOString(); return { data: null, error: null }; }
    case 'admin_list_role_requests': if (!isAdmin) return err('Operazione riservata agli amministratori');
      return { data: db.requests.filter((r) => r.status === a.p_status).map((r) => ({ ...r, user_id: 'u-' + r.who, nickname: nick[r.who], class_year: 4, class_section: 'A', is_player: !!db.players.find((p) => p.linked === r.who) })), error: null };
    case 'admin_decide_role_request': {
      if (!isAdmin) return err('Operazione riservata agli amministratori');
      if (String(a.p_note).trim().length < 3) return err('Motivazione obbligatoria (almeno 3 caratteri)');
      const r = db.requests.find((x) => x.id === a.p_request && x.status === 'pending'); if (!r) return err('Richiesta non trovata o già decisa');
      if (a.p_approve) { if (r.role === 'captain' && !db.players.find((p) => p.linked === r.who)) return err('Il capitano deve essere un giocatore riconosciuto dallo staff'); db.roles[r.who] = [...db.roles[r.who], r.role]; }
      r.status = a.p_approve ? 'approved' : 'rejected'; r.decision_note = a.p_note; r.decided_at = new Date().toISOString(); return { data: null, error: null };
    }
    case 'admin_set_role': { if (!isAdmin) return err('Operazione riservata agli amministratori'); const who = String(a.p_user).replace('u-', ''); if (!a.p_grant) { db.roles[who] = db.roles[who].filter((x) => x !== a.p_role); db.requests.filter((r) => r.who === who && r.role === a.p_role && r.status === 'approved').forEach((r) => (r.status = 'revoked')); } return { data: null, error: null }; }
    case 'callup_roster': if (!canCall) return err('Operazione riservata a capitano e staff'); return { data: db.players.map((p) => ({ player_id: p.id, display_name: p.name, shirt_number: p.number, role: p.role })), error: null };
    case 'list_callups': if (!canCall) return err('Operazione riservata a capitano e staff'); return { data: db.callups.filter((c) => c.match === a.p_match).map((c) => { const p = db.players.find((x) => x.id === c.player)!; return { player_id: c.player, display_name: p.name, shirt_number: p.number, status: c.status, responded_at: c.responded_at }; }), error: null };
    case 'set_callups': { if (!canCall) return err('Operazione riservata a capitano e staff'); const keep = db.callups.filter((c) => c.match === a.p_match && a.p_players.includes(c.player)); const add = a.p_players.filter((id: string) => !keep.some((c) => c.player === id)).map((id: string) => ({ match: a.p_match, player: id, status: 'called', responded_at: null })); db.callups = [...db.callups.filter((c) => c.match !== a.p_match), ...keep, ...add]; return { data: null, error: null }; }
    case 'my_callups': return { data: myPlayer ? db.callups.filter((c) => c.player === myPlayer.id).map((c) => ({ match_id: c.match, kickoff_at: db.match.kickoff_at, competition: 'Torneo', venue: 'Campo A', home_name: 'Cavour', away_name: 'Rivale', status: c.status, responded_at: c.responded_at })) : [], error: null };
    case 'respond_callup': { const c = myPlayer && db.callups.find((x) => x.match === a.p_match && x.player === myPlayer.id); if (!c) return err('Convocazione non trovata o partita già iniziata'); c.status = a.p_accept ? 'confirmed' : 'declined'; c.responded_at = new Date().toISOString(); return { data: null, error: null }; }
    case 'post_announcement': {
      if (!canCall) return err('Operazione riservata a capitano e staff');
      if (a.p_audience === 'all' && !staff) return err('Solo coach e amministratori scrivono a tutti');
      db.announcements.unshift({ id: uuid(), title: a.p_title, body: a.p_body, author_nickname: nick[as], author_role: isAdmin ? 'admin' : isCoach ? 'coach' : 'captain', audience: a.p_audience, created_at: new Date().toISOString(), who: as }); return { data: uuid(), error: null };
    }
    case 'list_announcements': return { data: db.announcements.filter((x) => x.audience === 'all' || canCall || !!myPlayer).map((x) => ({ ...x, can_delete: x.who === as || staff })), error: null };
    case 'delete_announcement': db.announcements = db.announcements.filter((x) => x.id !== a.p_id); return { data: null, error: null };
    case 'admin_list_publication': if (!isAdmin) return err('Operazione riservata agli amministratori');
      return { data: db.players.map((p) => ({ player_id: p.id, display_name: p.name, shirt_number: p.number, is_linked: !!p.linked, publication_allowed: !!db.allow[p.id], is_published: false })), error: null };
    case 'admin_set_publication_allowed': if (!isAdmin) return err('Operazione riservata agli amministratori'); if (String(a.p_note).trim().length < 3) return err('Indica la motivazione'); db.allow[a.p_player] = a.p_allowed; return { data: null, error: null };
    case 'get_my_photo_path': return { data: db.photoPath, error: null };
    case 'set_my_photo_path': { if (!db.consent) return err('Percorso non valido o consenso alla fotografia mancante'); if (!db.storage.includes(a.p_path)) return err('File non trovato: carica prima la fotografia'); const old = db.photoPath; db.photoPath = a.p_path; return { data: old, error: null }; }
    case 'clear_my_photo': { const old = db.photoPath; db.photoPath = null; return { data: old, error: null }; }
    case 'unread_notifications': return { data: db.notifications.filter((n) => !n.is_read).length, error: null };
    case 'my_notifications': return { data: db.notifications.map((n) => ({ ...n })), error: null };
    case 'mark_notifications_read': db.notifications.forEach((n) => { if (a.p_ids === null || a.p_ids.includes(n.id)) n.is_read = true; }); return { data: null, error: null };
    case 'get_notification_preferences': return { data: [{ ...db.prefs }], error: null };
    case 'set_notification_preferences': {
      for (const k of ['email_announcements', 'email_callups', 'email_decisions']) if (db.prefs[k] !== a['p_' + k]) db.consents.unshift({ kind: k, action: a['p_' + k] ? 'grant' : 'revoke', document_version: a.p_document_version, created_at: new Date().toISOString() });
      for (const k of Object.keys(db.prefs)) db.prefs[k] = a['p_' + k]; return { data: null, error: null };
    }
    case 'my_consents': return { data: db.consents, error: null };
    case 'request_account_deletion': return a.p_confirm === 'ELIMINA' ? { data: null, error: null } : err('Scrivi ELIMINA per confermare');
    case 'my_deletion_request': return { data: new Date().toISOString(), error: null };
    case 'cancel_account_deletion': return { data: null, error: null };
    case 'admin_list_deletion_requests': return isAdmin ? { data: db.deletions, error: null } : err('Operazione riservata agli amministratori');
    case 'admin_execute_account_deletion': db.deletions = db.deletions.filter((d) => d.id !== a.p_request); return { data: null, error: null };
    case 'create_match': return staff ? { data: uuid(), error: null } : err('Operazione riservata allo staff');
    case 'reschedule_match': return staff ? { data: null, error: null } : err('Operazione riservata allo staff');
    case 'roster_all': return staff ? { data: db.players.map((p) => ({ player_id: p.id, display_name: p.name, shirt_number: p.number, role: p.role, bio: null, is_active: true, is_linked: !!p.linked })), error: null } : err('Operazione riservata allo staff');
    case 'create_player': if (!staff) return err('Operazione riservata allo staff'); db.players.push({ id: uuid(), name: a.p_name, number: a.p_number, role: a.p_role, linked: null }); return { data: uuid(), error: null };
    case 'update_player': { const p = db.players.find((x) => x.id === a.p_player || x.id === a.p_id); if (p) Object.assign(p, { name: a.p_name, number: a.p_number, role: a.p_role }); return { data: null, error: null }; }
    case 'set_lineup': case 'set_match_result': case 'add_match_event': case 'create_prediction_question': case 'settle_question': case 'void_attendance':
      return staff ? { data: null, error: null } : err('Operazione riservata allo staff');
    case 'issue_checkin': return staff ? { data: [{ out_token: 'token-simulato', out_code: '482913', out_expires_at: new Date(Date.now() + 9e4).toISOString() }], error: null } : err('Operazione riservata allo staff');
    case 'check_in': return a.p_code === '482913' || a.p_token ? { data: null, error: null } : err('Codice non valido o scaduto');
    case 'match_attendance_list': return { data: [{ user_id: 'u1', nickname: 'Freccia', verified_at: new Date().toISOString(), method: 'qr', voided: false, void_reason: null }], error: null };
    case 'finished_matches': return { data: [{ ...db.match, id: 'm0', status: 'finished', home_score: 3, away_score: 1, kickoff_at: new Date(Date.now() - 7 * 864e5).toISOString() }], error: null };
    case 'submit_prediction': case 'cast_mvp_vote': case 'delete_poll': case 'save_my_player_profile': case 'set_my_photo_consent': case 'set_my_publication':
    case 'set_my_class': case 'set_my_nickname': case 'set_player_intent': case 'withdraw_my_participation':
      return { data: null, error: null };
    case 'admin_list_users': return isAdmin ? { data: [{ user_id: 'u-fan', nickname: 'tifoso', class_year: 4, class_section: 'A', account_status: 'active', roles: ['member'], created_at: new Date().toISOString(), last_seen_at: null }, { user_id: 'u-coach', nickname: 'coach', class_year: 5, class_section: 'B', account_status: 'active', roles: ['coach', 'member'], created_at: new Date().toISOString(), last_seen_at: new Date().toISOString() }], error: null } : err('Operazione riservata agli amministratori');
    case 'admin_list_player_claims': return isAdmin ? { data: a.p_status === 'pending' ? [{ claim_id: 'c1', nickname: 'tifoso', class_label: '4A', status: 'pending', requested_at: new Date().toISOString(), player_id: null, decision_note: null }] : [], error: null } : err('Operazione riservata agli amministratori');
    case 'admin_list_point_rules': return isAdmin ? { data: [{ code: 'attendance_verified', points: 40, description: 'Presenza verificata alla partita' }], error: null } : err('Operazione riservata agli amministratori');
    case 'admin_list_reports': return isAdmin ? { data: [{ id: 'r1', target_type: 'announcement', target_id: 'a1', reason: 'Testo da controllare', status: a.p_status, created_at: new Date().toISOString() }], error: null } : err('Operazione riservata agli amministratori');
    case 'admin_audit_log': return isAdmin ? { data: [{ occurred_at: new Date().toISOString(), action: 'role.granted', entity_type: 'user', entity_id: 'u-coach', actor_nickname: 'admin' }], error: null } : err('Operazione riservata agli amministratori');
    case 'admin_approve_player_claim': case 'admin_reject_player_claim': case 'admin_set_status': case 'admin_set_point_rule': case 'admin_set_report_status':
      return isAdmin ? { data: null, error: null } : err('Operazione riservata agli amministratori');
    case 'match_center': return { data: { status: 'live', half: 1, phase_started_at: new Date(Date.now() - 23 * 60000).toISOString(), server_now: new Date().toISOString(),
      events: [{ id: 'e1', minute: 12, kind: 'goal', player: 'Luca Bianchi', related: 'Dario Verdi', reactions: { fire: 3 }, mine: null }, { id: 'e2', minute: 20, kind: 'yellow', player: 'Rivale 5', related: null, reactions: {}, mine: null }],
      squad: db.players.map((p, i) => ({ player_id: p.id, name: p.name, number: p.number, role: p.role, starter: i < 2, on_field: i < 2 })),
      callups: db.players.map((p) => ({ name: p.name, number: p.number, available: true })),
      stats: [{ key: 'shots', cavour: 7, opponent: 4 }], can_manage: staff }, error: null };
    case 'react_event': case 'delete_match_event': case 'set_match_squad': case 'set_match_stat': return staff || name === 'react_event' ? { data: null, error: null } : err('Operazione riservata allo staff');
    case 'fancam_status': return { data: { public: false, state: 'off', operator: false, accepted: false, can_manage: staff, max_minutes: null, max_viewers: null, started_at: null, operator_name: null, authorization_note: null, viewers: null }, error: null };
    case 'admin_set_fancam_public': return isAdmin ? { data: null, error: null } : err('Operazione riservata agli amministratori');
    case 'my_stats': return { data: { attendance: 6, predictions: 8, predictions_settled: 6, predictions_correct: 4, mvp_votes: 3, points: 120, history: [{ at: new Date().toISOString(), amount: 40, reason: 'attendance_verified' }], mvp_awards: [] }, error: null };
    case 'my_agenda': return { data: [{ kind: 'match', at: db.match.kickoff_at, title: 'Cavour – Rivale', detail: 'Campo A', source_id: 'm1' }, { kind: 'prediction', at: db.match.predictions_close_at, title: 'Chi segna per primo?', detail: 'Scadenza pronostico', source_id: 'm1' }], error: null };
    case 'fantasy_insights': return { data: { round: { match_id: 'm0', label: 'Cavour – Rivale', top_players: [{ name: 'Luca B.', role: 'FWD', points: 14 }, { name: 'Dario V.', role: 'MID', points: 9 }, { name: 'Marco R.', role: 'GK', points: 7 }], top_teams: [{ name: 'I Fenomeni', nickname: 'tifoso', points: 41, mine: true }, { name: 'Bar Sport', nickname: 'x', points: 33, mine: false }] }, classes: [{ label: '4A', teams: 5, avg_points: 31.2, total_points: 156 }, { label: '3B', teams: 3, avg_points: 24.7, total_points: 74 }], trend: [{ label: 'a', points: 22, total: 22, rank: 4 }, { label: 'b', points: 41, total: 63, rank: 2 }, { label: 'c', points: 18, total: 81, rank: 1 }], records: [{ name: 'Luca B.', label: 'Cavour – Rivale', points: 14 }] }, error: null };
    case 'season_awards': return { data: [{ key: 'top_scorer', name: 'Luca B.', value: 7 }, { key: 'top_assist', name: 'Dario V.', value: 5 }, { key: 'mvp', name: 'Marco R.', value: 18 }], error: null };
    case 'fantasy_my_leagues': return { data: [{ id: 'l1', name: 'Quarta A', owner: true, code: 'K7M3QX', members: [{ nickname: 'tifoso', team: 'I Fenomeni', mine: true, points: 63, rank: 1 }, { nickname: 'marco', team: 'Bar Sport', mine: false, points: 41, rank: 2 }, { nickname: 'luca', team: null, mine: false, points: 0, rank: 3 }] }], error: null };
    case 'fantasy_create_league': return { data: 'K7M3QX', error: null };
    case 'fantasy_join_league': return { data: a.p_code === 'K7M3QX' ? 'Quarta A' : null, error: null };
    case 'fantasy_leave_league': case 'fantasy_remove_member': return { data: null, error: null };
    case 'fantasy_state': return { data: { season: null, player: { opted_in: false }, can_manage: staff }, error: null };
    case 'fantasy_standings': return { data: { teams: [], players: [], history: [] }, error: null };
    default: return err('RPC non simulata: ' + name);
  }
}

function makeClient(as: string): any {
  return {
    auth: { signOut: async () => ({ error: null }), mfa: {
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' }, error: null }),
      listFactors: async () => ({ data: { totp: [{ id: 'f', status: 'verified' }] }, error: null }),
    } },
    rpc(name: string, args: any = {}) {
      calls.push({ as, name, args });
      const res = handle(as, name, args);
      const p: any = Promise.resolve(res);
      p.maybeSingle = () => Promise.resolve(res);
      return p;
    },
    storage: {
      from: () => ({
        async upload(path: string, blob: Blob, opts: any) {
          (window as any).__uploads.push({ path, type: blob.type, size: blob.size, opts }); db.storage.push(path);
          const img = new Image(); const url = URL.createObjectURL(blob); await new Promise((r) => { img.onload = r; img.src = url; });
          (window as any).__uploads[(window as any).__uploads.length - 1].dims = [img.naturalWidth, img.naturalHeight];
          return { data: { path }, error: null };
        },
        async remove(paths: string[]) { (window as any).__removed.push(...paths); db.storage = db.storage.filter((p) => !paths.includes(p)); return { data: [], error: null }; },
        async createSignedUrl(path: string, secs: number) { (window as any).__signed.push({ path, secs }); return { data: { signedUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }, error: null }; },
      }),
    },
  };
}
(window as any).__uploads = []; (window as any).__removed = []; (window as any).__signed = [];

const clients: Record<string, any> = {};
const c = (as: string) => (clients[as] ??= makeClient(as));
const profile = { nickname: 'x', classYear: 4, classSection: 'A', isActive: true } as any;
const s = new URLSearchParams(location.search).get('s') ?? '';
const noop = () => undefined;
let view: any = <p>scenario sconosciuto</p>;
if (s.startsWith('dash-')) view = <Dashboard client={c(s.slice(5))} profile={profile} initialToken={null} />;
if (s === 'match') view = <MatchDetail client={c('fan')} matchId="m1" onBack={noop} />;
if (s === 'team') view = <Roster client={c('fan')} />;
if (s === 'player') view = <PlayerArea client={c('player')} />;
if (s === 'admin') view = <AdminPanel client={c('admin')} onClose={noop} />;
if (s === 'auth') view = <AuthScreen client={c('fan')} />;
if (s === 'staff') view = <StaffPanel client={c('coach')} isStaff isAdmin={false} onClose={noop} />;
if (s === 'roles') view = (<><RoleRequestPanel client={c('fan')} roles={[]} onClose={noop} /><hr /><RoleRequestsSection client={c('admin')} /></>);
if (s === 'rolesplayer') view = <RoleRequestPanel client={c('player')} roles={[]} onClose={noop} />;
if (s === 'captain') view = (<><CaptainPanel client={c('captain')} onClose={noop} /><hr /><MyCallups client={c('player')} /></>);
if (s === 'coachcallups') view = <CallupsEditor client={c('coach')} />;
if (s === 'ann-captain') view = <AnnouncementsSection client={c('captain')} canPost canPostAll={false} />;
if (s === 'ann-coach') view = <AnnouncementsSection client={c('coach')} canPost canPostAll />;
if (s === 'ann-fan') view = <AnnouncementsSection client={c('fan')} canPost={false} canPostAll={false} />;
if (s === 'photo') view = <PhotoManager client={c('player')} playerId="p-fan" consent />;
if (s === 'photo-noconsent') view = <PhotoManager client={c('player')} playerId="p-fan" consent={false} />;
if (s === 'publication') view = <PublicationSection client={c('admin')} />;
if (s === 'pending') view = <DeletionPendingScreen client={c('fan')} onCancelled={noop} />;
createRoot(document.getElementById('root')!).render(s === 'auth' || s.startsWith('dash-') ? view : <main className="qa-frame">{view}</main>);
