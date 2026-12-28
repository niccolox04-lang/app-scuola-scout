// Fornitori di IA in fila: se uno non risponde si passa al successivo.
// Le chiavi sono segreti della funzione, mai nel browser. Più chiavi per fornitore: separale con una virgola.
import type { Env } from '../_shared/http.ts';

interface Provider {
  id: string; nome: string; url: string; models: string[]; like: RegExp[]; kind?: 'anthropic';
  /** Riceve anche il testo scritto dagli studenti. Gli altri ricevono solo posizioni e mosse. */
  testo?: true;
}

// In ordine di preferenza. La chiave di ciascuno è <ID>_API_KEY oppure <ID>_API_KEYS, con più chiavi separate da virgole.
const LIST: Provider[] = [
  { id: 'anthropic', nome: 'Anthropic', url: 'https://api.anthropic.com/v1', models: ['claude-haiku-5-5'], like: [/haiku/], kind: 'anthropic', testo: true },
  { id: 'groq', nome: 'Groq', url: 'https://api.groq.com/openai/v1', models: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile'], like: [/gpt-oss-120b/, /70b/, /qwen|llama|gpt-oss/], testo: true },
  { id: 'cerebras', nome: 'Cerebras', url: 'https://api.cerebras.ai/v1', models: ['gpt-oss-120b'], like: [/gpt-oss-120b/, /70b/, /llama|qwen|glm/], testo: true },
  { id: 'mistral', nome: 'Mistral', url: 'https://api.mistral.ai/v1', models: ['mistral-small-latest', 'mistral-medium-latest'], like: [/^mistral-small/, /^mistral-medium/, /nemo/], testo: true },
  { id: 'gemini', nome: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-flash-latest'], like: [/flash-latest/, /flash/], testo: true },
  { id: 'cloudflare', nome: 'Cloudflare', url: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1', models: ['@cf/openai/gpt-oss-120b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'], like: [], testo: true },
  { id: 'nvidia', nome: 'NVIDIA', url: 'https://integrate.api.nvidia.com/v1', models: ['z-ai/glm-5.3-flash', 'nvidia/nemotron-3.5-lightning-30b-a3b'], like: [/flash/, /nemotron-3/, /gemma/], testo: true },
  { id: 'openai', nome: 'OpenAI', url: 'https://api.openai.com/v1', models: ['gpt-5.4-mini'], like: [/^gpt-[\d.]+-mini$/, /mini/], testo: true },
  { id: 'together', nome: 'Together', url: 'https://api.together.xyz/v1', models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo'], like: [/gpt-oss-120b/i, /70B-Instruct/i, /Instruct/i], testo: true },
  { id: 'venice', nome: 'Venice', url: 'https://api.venice.ai/api/v1', models: ['openai-gpt-oss-120b', 'mistral-5-flash'], like: [/gpt-oss-120b/, /mistral.*flash/], testo: true },
  { id: 'zai', nome: 'Z.ai', url: 'https://api.z.ai/api/paas/v4', models: ['glm-4.7-flash', 'glm-5.3-flash'], like: [/flash$/, /^glm/] },
  { id: 'deepseek', nome: 'DeepSeek', url: 'https://api.deepseek.com/v1', models: ['deepseek-chat'], like: [/flash/, /chat/] },
  { id: 'openrouter', nome: 'OpenRouter', url: 'https://openrouter.ai/api/v1', models: ['google/gemma-4-31b-it:free', 'z-ai/glm-5.3:free', 'openrouter/free'], like: [/:free$/] },
  { id: 'kilo', nome: 'Kilo', url: 'https://api.kilo.ai/api/gateway', models: ['kilo-auto/free', 'nvidia/nemotron-3.5-lightning:free'], like: [/:free$/] },
  { id: 'opencode', nome: 'OpenCode', url: 'https://opencode.ai/zen/v1', models: ['deepseek-v4.1-flash-free', 'big-pickle'], like: [/-free$/] },
  { id: 'agnes', nome: 'Agnes', url: 'https://apihub.agnes-ai.com/v1', models: ['agnes-3.0-flash', 'agnes-2.5-flash'], like: [/^agnes-[\d.]+-flash$/] },
  { id: 'bazaarlink', nome: 'BazaarLink', url: 'https://api.bazaarlink.ai/v1', models: ['auto:free', 'qwen/qwen3.7-flash:free'], like: [/:free$/] },
  { id: 'bai', nome: 'B.ai', url: 'https://api.b.ai/v1', models: [], like: [/free/, /gpt-oss-120b/, /flash/, /mini/] },
  { id: 'nomask', nome: 'NoMask', url: 'https://api.nomask.ai/v1', models: [], like: [/free/, /gpt-oss-120b/, /flash/, /mini/] },
  { id: 'axforge', nome: 'AxForge', url: 'https://api.axforge.ai/v1', models: [], like: [/free/, /gpt-oss-120b/, /flash/, /mini/] },
];
/** Mai scelti da soli: non sono per conversare, oppure sono senza protezioni. Qui ci sono studenti minorenni. */
const MAI = /embed|whisper|tts|guard|image|audio|video|vision|realtime|live|rerank|decider|decision|uncensored|unrestricted|abliterat|heretic|role-?play/i;

const pause = new Map<string, number>();        // chiave in pausa fino a…
const found = new Map<string, string>();        // modello scoperto per fornitore

interface Slot { p: Provider; key: string; n: number; tag: string; url: string; models: string[] }

export function slots(env: Env, spenti: string[] = []): Slot[] {
  const order = (env('AI_ORDER') ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const list = (order.length ? order.flatMap((id) => LIST.filter((p) => p.id === id)) : LIST).filter((p) => !spenti.includes(p.id));
  return list.flatMap((p) => {
    const N = p.id.toUpperCase(); const account = (env('CLOUDFLARE_ACCOUNT_ID') ?? '').trim();
    const url = env(`${N}_BASE_URL`) ?? p.url.replace('{account}', account);
    if (p.id === 'cloudflare' && !account && url === p.url.replace('{account}', '')) return [];
    const keys = [...new Set(`${env(`${N}_API_KEY`) ?? ''},${env(`${N}_API_KEYS`) ?? ''}`.split(',').map((k) => k.trim()).filter(Boolean))];
    const models = [...new Set([found.get(p.id), env(`${N}_MODEL`), ...p.models].filter((m): m is string => Boolean(m)))];
    return keys.map((key, i) => ({ p, key, n: i + 1, tag: `${p.id}#${i + 1}`, url, models }));
  });
}
/** Con più chiavi dello stesso fornitore si parte ogni volta da una diversa, così il carico si divide. */
const giro = (l: Slot[]): Slot[] => [...new Set(l.map((s) => s.p.id))].flatMap((id) => { const g = l.filter((s) => s.p.id === id); const k = Math.floor(Math.random() * g.length); return [...g.slice(k), ...g.slice(0, k)]; });

const headers = (s: Slot): Record<string, string> => s.p.kind === 'anthropic'
  ? { 'Content-Type': 'application/json', 'x-api-key': s.key, 'anthropic-version': '2023-06-01' }
  : { 'Content-Type': 'application/json', Authorization: `Bearer ${s.key}` };

class HttpError extends Error { status: number; constructor(status: number) { super(`http ${status}`); this.status = status; } }

async function call(s: Slot, model: string, system: string, user: string, ms: number): Promise<string> {
  const anthropic = s.p.kind === 'anthropic';
  const r = await fetch(s.url + (anthropic ? '/messages' : '/chat/completions'), {
    method: 'POST', headers: headers(s), signal: AbortSignal.timeout(ms),
    body: JSON.stringify(anthropic
      ? { model, max_tokens: 1500, system, messages: [{ role: 'user', content: user }] }
      : { model, ...(/^glm-4/.test(model) ? { thinking: { type: 'disabled' } } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  });
  if (!r.ok) throw new HttpError(r.status);
  const j = await r.json();
  const text = anthropic ? (j.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('') : j.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new Error('risposta vuota');
  return text;
}

/** I nomi dei modelli cambiano spesso: se quelli previsti non ci sono più, ne sceglie uno dall'elenco del fornitore. */
async function discover(s: Slot): Promise<string | null> {
  if (!s.p.like.length) return null;
  const r = await fetch(`${s.url}/models`, { headers: headers(s), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new HttpError(r.status);
  const j = await r.json();
  const ids: string[] = (j.data ?? []).map((m: { id: string }) => String(m.id).replace(/^models\//, '')).filter((i: string) => !MAI.test(i));
  for (const l of s.p.like) { const hit = ids.find((i) => l.test(i) && !s.models.includes(i)); if (hit) return hit; }
  return null;
}

/** Prova i modelli di un fornitore: passa al successivo solo se il nome non è accettato. */
async function talk(s: Slot, system: string, user: string, end: number, max: number): Promise<{ text: string; model: string }> {
  let last: unknown = new Error('nessun modello');
  const prova = async (model: string) => { const text = await call(s, model, system, user, Math.max(1500, Math.min(end - Date.now(), max))); found.set(s.p.id, model); return { text, model }; };
  for (const m of s.models.slice(0, 3)) {
    try { return await prova(m); } catch (e) { last = e; if (!(e instanceof HttpError) || ![400, 404, 410, 422].includes(e.status) || end - Date.now() < 2000) throw e; }
  }
  const other = await discover(s);
  if (!other) throw last;
  return prova(other);
}

/** Prova i fornitori in ordine finché uno dà una risposta che supera il controllo. null: nessuno disponibile. */
export async function ask<T>(env: Env, system: string, user: string, check: (json: unknown) => T | null, o: { spenti?: string[]; testo?: boolean; budgetMs?: number } = {}): Promise<{ value: T; provider: string } | null> {
  const end = Date.now() + (o.budgetMs ?? 28_000);
  for (const s of giro(slots(env, o.spenti)).filter((x) => !o.testo || x.p.testo)) {
    if (end - Date.now() < 2500) break;
    if ((pause.get(s.tag) ?? 0) > Date.now()) continue;
    try {
      const value = check(parseJson((await talk(s, system, user, end, 11_000)).text));
      if (value !== null) return { value, provider: s.p.id };
      console.warn(s.tag, 'risposta non valida');
    } catch (e) {
      const st = e instanceof HttpError ? e.status : 0;
      pause.set(s.tag, Date.now() + (st === 401 || st === 403 ? 600_000 : st === 429 || st === 402 ? 60_000 : 15_000));
      console.warn(s.tag, st || (e instanceof Error ? e.name : 'errore'));
    }
  }
  return null;
}

export interface Esito { id: string; nome: string; testo: boolean; chiavi: { n: number; ok: boolean; model: string | null; ms: number; motivo: string | null }[] }
const perche = (e: unknown): string => {
  const st = e instanceof HttpError ? e.status : 0;
  if (st === 401 || st === 403) return 'Chiave non accettata';
  if (st === 402) return 'Credito finito';
  if (st === 429) return 'Limite raggiunto, riprova tra poco';
  if (st) return `Errore ${st}`;
  return e instanceof Error && /Timeout|Abort/.test(e.name) ? 'Troppo lento' : e instanceof Error && e.message === 'nessun modello' ? 'Nessun modello adatto' : 'Non risponde';
};
/** Prova vera di ogni chiave, per il centro di amministrazione. Le chiavi non escono mai da qui. */
export async function provaTutti(env: Env): Promise<Esito[]> {
  const all = slots(env);
  const esiti = await Promise.all(all.map(async (s) => {
    const t = Date.now();
    try {
      const r = await talk(s, 'Rispondi solo con il JSON richiesto.', 'Quanti pedoni ha ogni giocatore all\'inizio di una partita a scacchi? JSON: {"pedoni":numero}', t + 20_000, 12_000);
      const ok = Number((parseJson(r.text) as { pedoni?: unknown } | null)?.pedoni) === 8;
      if (ok) pause.delete(s.tag);
      return { n: s.n, ok, model: r.model, ms: Date.now() - t, motivo: ok ? null : 'Risposta sbagliata' };
    } catch (e) { return { n: s.n, ok: false, model: null, ms: Date.now() - t, motivo: perche(e) }; }
  }));
  return LIST.map((p) => ({ id: p.id, nome: p.nome, testo: Boolean(p.testo), chiavi: esiti.filter((_, i) => all[i].p === p) }));
}

export function parseJson(text: string): unknown {
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}
export const resetProviders = () => { pause.clear(); found.clear(); };
