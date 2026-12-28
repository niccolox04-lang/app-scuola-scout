// CAV-FC · invio delle email in coda (community.email_outbox) tramite le API di Brevo.
// STATO: PRONTA, NON PUBBLICATA E NON PROVATA. Non invia nulla finché non vengono configurati
// i secret e pubblicata la funzione: vedi docs/15-notifiche.md.
//
// Secret richiesti (mai nel frontend): BREVO_API_KEY, MAIL_FROM, CRON_SECRET.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono forniti dall'ambiente delle Edge Functions.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

interface QueuedEmail { id: number; email: string; subject: string; body: string }

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const apiKey = Deno.env.get('BREVO_API_KEY');
  const from = Deno.env.get('MAIL_FROM');
  if (!cronSecret || !apiKey || !from) return json(503, { error: 'Invio email non configurato' });
  if (req.method !== 'POST' || req.headers.get('x-cron-secret') !== cronSecret) return json(401, { error: 'Non autorizzato' });

  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data, error } = await client.rpc('service_claim_emails', { p_limit: 20 });
  if (error) return json(500, { error: 'Lettura della coda non riuscita' });

  let sent = 0;
  for (const mail of (data ?? []) as QueuedEmail[]) {
    let failure: string | null = null;
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: { email: from, name: 'CAV-FC' },
          to: [{ email: mail.email }],
          subject: mail.subject,
          textContent: `${mail.body}\n\nRicevi questo messaggio perché hai dato il consenso in CAV-FC. Puoi revocarlo in "Il mio account".`,
        }),
      });
      if (!res.ok) failure = `Brevo ${res.status}`;
    } catch {
      failure = 'Errore di rete';
    }
    if (!failure) sent += 1;
    await client.rpc('service_mark_email', { p_id: mail.id, p_ok: failure === null, p_error: failure });
  }
  return json(200, { claimed: (data ?? []).length, sent });
});
