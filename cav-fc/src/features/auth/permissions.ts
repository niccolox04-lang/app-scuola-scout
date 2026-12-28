// Mappa dei ruoli sulle capacità di interfaccia. Serve solo a mostrare o nascondere le sezioni:
// ogni operazione viene comunque verificata dal database (docs/14-ruoli.md).
export interface Permissions {
  isAdmin: boolean;
  isCoach: boolean;
  isCaptain: boolean;
  /** coach o admin: formazioni, dati ufficiali, check-in, risultati */
  isStaff: boolean;
  /** capitano, coach o admin: convocazioni e comunicazioni alla squadra */
  canCallUp: boolean;
  /** coach o admin: comunicazioni a tutti */
  canPostToAll: boolean;
}

export function permissionsFor(roles: readonly string[]): Permissions {
  const isAdmin = roles.includes('admin');
  const isCoach = roles.includes('coach');
  const isCaptain = roles.includes('captain');
  const isStaff = isAdmin || isCoach;
  return {
    isAdmin,
    isCoach,
    isCaptain,
    isStaff,
    canCallUp: isStaff || isCaptain,
    canPostToAll: isStaff,
  };
}
