import { handler } from './handler.ts';
import { vaultEnv } from './vault.ts';

Deno.serve(async (req) => {
  const dalVault = await vaultEnv();
  return handler((name) => Deno.env.get(name) ?? dalVault[name])(req);
});
