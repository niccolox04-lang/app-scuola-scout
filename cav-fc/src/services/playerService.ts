import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProfileInput } from '../features/player/playerProfileForm';

// Versione dei testi che il giocatore accetta. I testi devono essere approvati dalla scuola
// e da un professionista prima del lancio (docs/11-adesione-giocatori.md).
export const DOCUMENT_VERSION = '2026-11-30-v1';

export type Intent = 'undecided' | 'player' | 'fan';
export type ClaimStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'withdrawn';

export interface PlayerState {
  intent: Intent;
  claimStatus: ClaimStatus;
  linked: boolean;
  claimNote: string | null;
}

const INTENTS: readonly Intent[] = ['undecided', 'player', 'fan'];
const CLAIMS: readonly ClaimStatus[] = ['none', 'pending', 'approved', 'rejected', 'withdrawn'];

function first(data: unknown): Record<string, unknown> | undefined {
  return (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
}

export async function fetchMyPlayerState(client: SupabaseClient): Promise<PlayerState> {
  const { data, error } = await client.rpc('my_player_state');
  if (error) throw new Error(error.message);
  const r = first(data);
  if (!r) throw new Error('Stato dell’adesione non disponibile');
  // Un valore sconosciuto è un errore: non viene trattato come "nessuna scelta"
  if (!INTENTS.includes(r.intent as Intent)) throw new Error(`Scelta non riconosciuta: ${String(r.intent)}`);
  if (!CLAIMS.includes(r.claim_status as ClaimStatus)) throw new Error(`Stato non riconosciuto: ${String(r.claim_status)}`);
  return {
    intent: r.intent as Intent,
    claimStatus: r.claim_status as ClaimStatus,
    linked: Boolean(r.linked),
    claimNote: (r.claim_note as string | null) ?? null,
  };
}

export async function setPlayerIntent(client: SupabaseClient, intent: 'player' | 'fan'): Promise<void> {
  const { error } = await client.rpc('set_player_intent', { p_intent: intent });
  if (error) throw new Error(error.message);
}

export async function withdrawParticipation(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('withdraw_my_participation');
  if (error) throw new Error(error.message);
}

export interface MyPlayerProfile {
  playerId: string;
  displayName: string;
  shirtNumber: number | null;
  role: string | null;
  sportsName: string | null;
  secondaryRole: string | null;
  heightCm: number | null;
  preferredFoot: string | null;
  traits: string | null;
  bio: string | null;
  isPublished: boolean;
  publishedAt: string | null;
  photoConsent: boolean;
}

export async function getMyPlayerProfile(client: SupabaseClient): Promise<MyPlayerProfile | null> {
  const { data, error } = await client.rpc('get_my_player_profile');
  if (error) throw new Error(error.message);
  const r = first(data);
  if (!r) return null;
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const t = (v: unknown) => (v as string | null) ?? null;
  return {
    playerId: String(r.player_id),
    displayName: String(r.display_name),
    shirtNumber: n(r.shirt_number),
    role: t(r.role),
    sportsName: t(r.sports_name),
    secondaryRole: t(r.secondary_role),
    heightCm: n(r.height_cm),
    preferredFoot: t(r.preferred_foot),
    traits: t(r.traits),
    bio: t(r.bio),
    isPublished: Boolean(r.is_published),
    publishedAt: t(r.published_at),
    photoConsent: Boolean(r.photo_consent),
  };
}

export async function saveMyPlayerProfile(client: SupabaseClient, input: ProfileInput): Promise<void> {
  const { error } = await client.rpc('save_my_player_profile', {
    p_sports_name: input.sportsName,
    p_secondary_role: input.secondaryRole,
    p_height_cm: input.heightCm,
    p_preferred_foot: input.preferredFoot,
    p_traits: input.traits,
    p_bio: input.bio,
  });
  if (error) throw new Error(error.message);
}

// Pubblicazione: atto separato dal salvataggio, con conferma esplicita registrata nel database
export async function setPublication(client: SupabaseClient, publish: boolean, confirmed: boolean): Promise<void> {
  const { error } = await client.rpc('set_my_publication', {
    p_publish: publish,
    p_confirmed: confirmed,
    p_document_version: DOCUMENT_VERSION,
  });
  if (error) throw new Error(error.message);
}

export async function setPhotoConsent(client: SupabaseClient, grant: boolean): Promise<void> {
  const { error } = await client.rpc('set_my_photo_consent', {
    p_grant: grant,
    p_document_version: DOCUMENT_VERSION,
  });
  if (error) throw new Error(error.message);
}

// ---- Amministrazione (solo admin con MFA, verificato nel database) ----
export interface ClaimRow {
  claimId: string;
  nickname: string | null;
  classLabel: string | null;
  status: string;
  requestedAt: string;
  playerId: string | null;
  decisionNote: string | null;
}

export async function fetchClaims(client: SupabaseClient, status: string): Promise<ClaimRow[]> {
  const { data, error } = await client.rpc('admin_list_player_claims', { p_status: status });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    claimId: String(r.claim_id),
    nickname: (r.nickname as string | null) ?? null,
    classLabel: (r.class_label as string | null) ?? null,
    status: String(r.status),
    requestedAt: String(r.requested_at),
    playerId: (r.player_id as string | null) ?? null,
    decisionNote: (r.decision_note as string | null) ?? null,
  }));
}

export async function approveClaim(client: SupabaseClient, claimId: string, playerId: string, note: string): Promise<void> {
  const { error } = await client.rpc('admin_approve_player_claim', {
    p_claim: claimId, p_player: playerId, p_note: note,
  });
  if (error) throw new Error(error.message);
}

export async function rejectClaim(client: SupabaseClient, claimId: string, note: string): Promise<void> {
  const { error } = await client.rpc('admin_reject_player_claim', { p_claim: claimId, p_note: note });
  if (error) throw new Error(error.message);
}
