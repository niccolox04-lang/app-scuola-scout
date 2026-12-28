import type { SupabaseClient } from '@supabase/supabase-js';
import { rpc } from './rpc';

export interface MyStats {
  attendance: number; predictions: number; predictions_settled: number; predictions_correct: number;
  mvp_votes: number; points: number;
  history: Array<{ at: string; amount: number; reason: string }>;
  mvp_awards: Array<{ match_id: string; label: string; player: string | null; votes: number }>;
}
export interface AgendaItem { kind: 'match' | 'callup' | 'prediction' | 'mvp' | 'market' | string; at: string; title: string; detail: string | null; source_id: string | null }

export const fetchMyStats = (c: SupabaseClient) => rpc<MyStats>(c, 'my_stats');
export const fetchAgenda = async (c: SupabaseClient) => (await rpc<AgendaItem[] | null>(c, 'my_agenda')) ?? [];

export interface Award { key: 'top_scorer' | 'top_assist' | 'mvp' | 'wall'; name: string; value: number }
export const fetchAwards = async (c: SupabaseClient) => (await rpc<Award[] | null>(c, 'season_awards')) ?? [];
