import type { SupabaseClient } from '@supabase/supabase-js';

export interface PollOption {
  id: string;
  label: string;
  votes: number | null; // null finché i risultati non sono visibili
}

export interface Poll {
  id: string;
  question: string;
  closesAt: string;
  isOpen: boolean;
  myOption: string | null;
  resultsVisible: boolean;
  options: PollOption[];
}

type Raw = Record<string, unknown>;

export async function fetchPolls(client: SupabaseClient): Promise<Poll[]> {
  const { data, error } = await client.rpc('list_polls');
  if (error) throw new Error(error.message);
  return ((Array.isArray(data) ? data : []) as Raw[]).map((p) => ({
    id: String(p.id),
    question: String(p.question),
    closesAt: String(p.closes_at),
    isOpen: p.is_open === true,
    myOption: typeof p.my_option === 'string' ? p.my_option : null,
    resultsVisible: p.results_visible === true,
    options: ((p.options ?? []) as Raw[]).map((o) => ({
      id: String(o.id),
      label: String(o.label),
      votes: typeof o.votes === 'number' ? o.votes : null,
    })),
  }));
}

export async function castPollVote(client: SupabaseClient, pollId: string, optionId: string): Promise<void> {
  const { error } = await client.rpc('cast_poll_vote', { p_poll: pollId, p_option: optionId });
  if (error) throw new Error(error.message);
}

export async function createPoll(
  client: SupabaseClient, question: string, options: string[], closesAt: string,
): Promise<void> {
  const { error } = await client.rpc('create_poll', { p_question: question, p_options: options, p_closes_at: closesAt });
  if (error) throw new Error(error.message);
}

export async function deletePoll(client: SupabaseClient, pollId: string): Promise<void> {
  const { error } = await client.rpc('delete_poll', { p_poll: pollId });
  if (error) throw new Error(error.message);
}
