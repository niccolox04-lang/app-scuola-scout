const params = new URLSearchParams(window.location.search);

export function hasWebGL(): boolean {
  // ?leggera forza la versione fotografica, senza 3D.
  if (params.has('leggera')) return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

export const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

export const lowPower =
  (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) ||
  (nav.hardwareConcurrency ?? 8) <= 4 ||
  !!nav.connection?.saveData;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
