// Riceve una mossa, la controlla con le regole degli scacchi e la registra.
import { type Checks, playMove, UCI, type Variant } from '../_shared/rules.ts';
import { type Env, Refused, rpc, serve } from '../_shared/http.ts';

interface State { me: string; color: 'w' | 'b'; status: string; fen: string; fenStart: string; moves: string[]; ply: number; variant: Variant; checks: Checks }

export const handler = (env: Env) => serve(env, async (body, token) => {
  const { game, uci, ply } = body;
  if (typeof game !== 'string' || !/^[0-9a-f-]{36}$/.test(game) || typeof uci !== 'string' || !UCI.test(uci) || typeof ply !== 'number') throw new Refused('Mossa non valida');
  const s = await rpc<State>(env, 'game_state', { p_game: game }, { token });
  if (s.status !== 'active') throw new Refused('La partita è finita', 409);
  if (s.fen.split(' ')[1] !== s.color) throw new Refused('Non è il tuo turno', 409);
  if (s.ply !== ply) throw new Refused('La posizione è cambiata', 409);
  const m = playMove({ fenStart: s.fenStart, moves: s.moves, variant: s.variant, checks: s.checks }, uci);
  if (!m) throw new Refused('Mossa non consentita', 422);
  const r = await rpc<{ ok: boolean; error?: string }>(env, 'commit_move', {
    p_game: game, p_user: s.me, p_ply: ply, p_uci: m.uci, p_san: m.san, p_fen: m.fen,
    p_checks_w: m.checks.w, p_checks_b: m.checks.b, p_result: m.end?.result ?? null, p_reason: m.end?.reason ?? null,
  }, 'server');
  if (!r.ok) throw new Refused(r.error ?? 'Mossa non registrata', 409);
  // stato già aggiornato, così l'app non deve fare una seconda richiesta
  return rpc(env, 'game_state', { p_game: game }, { token });
});
