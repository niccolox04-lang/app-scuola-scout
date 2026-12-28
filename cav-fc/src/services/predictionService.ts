import type { SupabaseClient } from '@supabase/supabase-js';

export interface QuestionRow {
  questionId: string;
  matchId: string;
  prompt: string;
  options: string[];
  points: number;
  closesAt: string;
  status: string;
  correctOption: string | null;
  myOption: string | null;
}

export async function fetchOpenQuestions(client: SupabaseClient): Promise<QuestionRow[]> {
  const { data, error } = await client.rpc('open_questions');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    questionId: String(r.question_id),
    matchId: String(r.match_id),
    prompt: String(r.prompt),
    options: Array.isArray(r.options) ? r.options.map(String) : [],
    points: Number(r.points),
    closesAt: String(r.closes_at),
    status: String(r.status),
    correctOption: (r.correct_option as string | null) ?? null,
    myOption: (r.my_option as string | null) ?? null,
  }));
}

export async function submitPrediction(client: SupabaseClient, questionId: string, option: string): Promise<void> {
  const { error } = await client.rpc('submit_prediction', { p_question: questionId, p_option: option });
  if (error) throw new Error(error.message);
}

export async function createQuestion(
  client: SupabaseClient,
  input: { matchId: string; prompt: string; options: string[]; points: number; closesAt: Date },
): Promise<void> {
  const { error } = await client.rpc('create_prediction_question', {
    p_match: input.matchId,
    p_prompt: input.prompt,
    p_options: input.options,
    p_points: input.points,
    p_closes_at: input.closesAt.toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function settleQuestion(client: SupabaseClient, questionId: string, correct: string): Promise<number> {
  const { data, error } = await client.rpc('settle_question', { p_question: questionId, p_correct: correct });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}
