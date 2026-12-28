// Decide il passo MFA da mostrare. Logica pura, testata.
export type MfaStep = 'ok' | 'challenge' | 'enroll';

export function decideMfaStep(input: { currentLevel: string | null; hasVerifiedFactor: boolean }): MfaStep {
  if (input.currentLevel === 'aal2') return 'ok';
  return input.hasVerifiedFactor ? 'challenge' : 'enroll';
}
