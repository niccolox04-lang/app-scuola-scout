// Validazione del profilo sportivo del giocatore. Specchio di football.save_my_player_profile
// e football.set_my_publication: il client dà il feedback, il database decide.
export const SECONDARY_ROLES = ['GK', 'DEF', 'MID', 'FWD'] as const;
export const FEET = ['left', 'right', 'both'] as const;
export const FOOT_LABEL: Record<string, string> = { left: 'Sinistro', right: 'Destro', both: 'Entrambi' };

export interface ProfileInput {
  sportsName: string | null;
  secondaryRole: string | null;
  heightCm: number | null;
  preferredFoot: string | null;
  traits: string | null;
  bio: string | null;
}

export interface ProfileRaw {
  sportsName: string;
  secondaryRole: string;
  heightCm: string;
  preferredFoot: string;
  traits: string;
  bio: string;
}

export type ProfileFormResult = { ok: true; value: ProfileInput } | { ok: false; error: string };

export function validateProfileForm(raw: ProfileRaw): ProfileFormResult {
  const sportsName = raw.sportsName.trim();
  if (sportsName !== '' && (sportsName.length < 2 || sportsName.length > 30)) {
    return { ok: false, error: 'Il nome sportivo deve avere da 2 a 30 caratteri' };
  }
  if (raw.secondaryRole !== '' && !(SECONDARY_ROLES as readonly string[]).includes(raw.secondaryRole)) {
    return { ok: false, error: 'Ruolo secondario non valido' };
  }
  let heightCm: number | null = null;
  if (raw.heightCm.trim() !== '') {
    const h = Number(raw.heightCm);
    if (!Number.isInteger(h) || h < 120 || h > 230) {
      return { ok: false, error: 'L’altezza deve essere tra 120 e 230 cm' };
    }
    heightCm = h;
  }
  if (raw.preferredFoot !== '' && !(FEET as readonly string[]).includes(raw.preferredFoot)) {
    return { ok: false, error: 'Piede preferito non valido' };
  }
  const traits = raw.traits.trim();
  if (traits.length > 200) return { ok: false, error: 'Le caratteristiche superano 200 caratteri' };
  const bio = raw.bio.trim();
  if (bio.length > 400) return { ok: false, error: 'La presentazione supera 400 caratteri' };

  return {
    ok: true,
    value: {
      sportsName: sportsName === '' ? null : sportsName,
      secondaryRole: raw.secondaryRole === '' ? null : raw.secondaryRole,
      heightCm,
      preferredFoot: raw.preferredFoot === '' ? null : raw.preferredFoot,
      traits: traits === '' ? null : traits,
      bio: bio === '' ? null : bio,
    },
  };
}

// Motivi per cui la pubblicazione non può avvenire. Lista vuota = pubblicabile.
export function publishBlockers(input: { sportsName: string | null; linked: boolean; confirmed: boolean }): string[] {
  const reasons: string[] = [];
  if (!input.linked) reasons.push('Il profilo deve essere collegato a un riconoscimento approvato');
  if (!input.sportsName) reasons.push('Inserisci il nome sportivo');
  if (!input.confirmed) reasons.push('Conferma la pubblicazione');
  return reasons;
}
