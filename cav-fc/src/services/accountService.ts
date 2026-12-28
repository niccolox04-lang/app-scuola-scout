import type { SupabaseClient } from '@supabase/supabase-js';

export const DELETION_WORD = 'ELIMINA';
const BUCKET = 'player-photos';

export interface ConsentEntry {
  kind: string;
  action: 'grant' | 'revoke';
  documentVersion: string;
  createdAt: string;
}

export interface DeletionRequest {
  id: string;
  nickname: string;
  classLabel: string | null;
  requestedAt: string;
  photoPaths: string[];
}

type Raw = Record<string, unknown>;

export async function fetchMyConsents(client: SupabaseClient): Promise<ConsentEntry[]> {
  const { data, error } = await client.rpc('my_consents');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Raw[]).map((r) => ({
    kind: String(r.kind),
    action: r.action === 'grant' ? 'grant' : 'revoke',
    documentVersion: String(r.document_version),
    createdAt: String(r.created_at),
  }));
}

export async function requestAccountDeletion(client: SupabaseClient, confirm: string): Promise<void> {
  const { error } = await client.rpc('request_account_deletion', { p_confirm: confirm });
  if (error) throw new Error(error.message);
}

export async function cancelAccountDeletion(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('cancel_account_deletion');
  if (error) throw new Error(error.message);
}

export async function fetchMyDeletionRequest(client: SupabaseClient): Promise<string | null> {
  const { data, error } = await client.rpc('my_deletion_request');
  if (error) throw new Error(error.message);
  return typeof data === 'string' ? data : null;
}

export async function fetchDeletionRequests(client: SupabaseClient): Promise<DeletionRequest[]> {
  const { data, error } = await client.rpc('admin_list_deletion_requests');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Raw[]).map((r) => ({
    id: String(r.id),
    nickname: String(r.nickname ?? '(senza nickname)'),
    classLabel: typeof r.class_label === 'string' ? r.class_label : null,
    requestedAt: String(r.requested_at),
    photoPaths: Array.isArray(r.photo_paths) ? r.photo_paths.map(String) : [],
  }));
}

// Irreversibile. I file vanno rimossi con l'API di Storage prima che il database accetti l'eliminazione.
export async function executeAccountDeletion(
  client: SupabaseClient, request: DeletionRequest, confirm: string,
): Promise<void> {
  if (confirm !== DELETION_WORD) throw new Error(`Scrivi ${DELETION_WORD} per confermare`);
  if (request.photoPaths.length > 0) {
    const rm = await client.storage.from(BUCKET).remove(request.photoPaths);
    if (rm.error) throw new Error(`Fotografie non rimosse: ${rm.error.message}`);
  }
  const { error } = await client.rpc('admin_execute_account_deletion', { p_request: request.id, p_confirm: confirm });
  if (error) throw new Error(error.message);
}
