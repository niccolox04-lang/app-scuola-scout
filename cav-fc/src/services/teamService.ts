import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlayerInput } from '../features/staff/playerForm';

// Giocatore visibile nella sezione Squadra: solo i profili approvati, collegati e pubblicati.
export interface Player {
  id: string;
  name: string;
  number: number | null;
  role: string | null;
  bio: string | null;
  photoPath: string | null;
  secondaryRole: string | null;
  heightCm: number | null;
  preferredFoot: string | null;
  traits: string | null;
}

// Record sportivo gestito dallo staff (inclusi i giocatori non ancora collegati)
export interface PlayerAdmin {
  id: string;
  name: string;
  number: number | null;
  role: string | null;
  bio: string | null;
  isActive: boolean;
  isLinked: boolean;
}

const toNumber = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);
const toText = (v: unknown): string | null => (v as string | null) ?? null;

export async function fetchRoster(client: SupabaseClient): Promise<Player[]> {
  const { data, error } = await client.rpc('roster');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.player_id),
    name: String(r.display_name),
    number: toNumber(r.shirt_number),
    role: toText(r.role),
    bio: toText(r.bio),
    photoPath: toText(r.photo_path),
    secondaryRole: toText(r.secondary_role),
    heightCm: toNumber(r.height_cm),
    preferredFoot: toText(r.preferred_foot),
    traits: toText(r.traits),
  }));
}

export async function fetchRosterAll(client: SupabaseClient): Promise<PlayerAdmin[]> {
  const { data, error } = await client.rpc('roster_all');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.player_id),
    name: String(r.display_name),
    number: toNumber(r.shirt_number),
    role: toText(r.role),
    bio: toText(r.bio),
    isActive: Boolean(r.is_active),
    isLinked: Boolean(r.is_linked),
  }));
}

export async function createPlayer(client: SupabaseClient, input: PlayerInput): Promise<void> {
  const { error } = await client.rpc('create_player', {
    p_name: input.name,
    p_number: input.number,
    p_role: input.role,
    p_bio: input.bio,
  });
  if (error) throw new Error(error.message);
}

export async function updatePlayer(
  client: SupabaseClient,
  id: string,
  input: PlayerInput & { isActive: boolean },
): Promise<void> {
  const { error } = await client.rpc('update_player', {
    p_player: id,
    p_name: input.name,
    p_number: input.number,
    p_role: input.role,
    p_bio: input.bio,
    p_active: input.isActive,
  });
  if (error) throw new Error(error.message);
}
