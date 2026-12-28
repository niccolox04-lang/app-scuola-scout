// Validazione del modulo giocatore. Specchio delle regole nel database (football.create_player,
// football.update_player): il client dà il feedback, il database decide.
export const PLAYER_ROLES = ['GK', 'DEF', 'MID', 'FWD'] as const;

export interface PlayerInput {
  name: string;
  number: number | null;
  role: string | null;
  bio: string | null;
}

export type PlayerFormResult =
  | { ok: true; value: PlayerInput }
  | { ok: false; error: string };

export function validatePlayerForm(raw: {
  name: string;
  number: string;
  role: string;
  bio: string;
}): PlayerFormResult {
  const name = raw.name.trim();
  if (name.length < 2 || name.length > 40) {
    return { ok: false, error: 'Il nome deve avere da 2 a 40 caratteri' };
  }

  let number: number | null = null;
  if (raw.number.trim() !== '') {
    const n = Number(raw.number);
    if (!Number.isInteger(n) || n < 1 || n > 99) {
      return { ok: false, error: 'Il numero di maglia deve essere tra 1 e 99' };
    }
    number = n;
  }

  let role: string | null = null;
  if (raw.role !== '') {
    if (!(PLAYER_ROLES as readonly string[]).includes(raw.role)) {
      return { ok: false, error: 'Ruolo non valido' };
    }
    role = raw.role;
  }

  const bio = raw.bio.trim();
  if (bio.length > 400) {
    return { ok: false, error: 'La presentazione supera 400 caratteri' };
  }

  return { ok: true, value: { name, number, role, bio: bio === '' ? null : bio } };
}
