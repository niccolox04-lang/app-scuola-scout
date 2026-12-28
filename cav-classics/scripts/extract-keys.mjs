// Uso LOCALE: node scripts/extract-keys.mjs percorso/chiana-arena.html > chiavi-netlify.txt
// Decodifica le chiavi XOR/base64 del vecchio HTML e stampa righe NOME_API_KEYS=... da incollare su Netlify.
// Non committare mai l'output. Le chiavi gia' presenti in un HTML pubblico vanno considerate esposte: meglio ruotarle.
import { readFileSync } from "node:fs";
const t = readFileSync(process.argv[2], "utf8"), salt = /SALT\s*=\s*'([^']+)'/.exec(t)?.[1] ?? "";
const dec = (s) => { if (!s) return ""; const r = Buffer.from(s, "base64"); return new TextDecoder().decode(Uint8Array.from(r, (c, i) => c ^ salt.charCodeAt(i % salt.length))); };
const ENV = { "NVIDIA NIM": "NVIDIA", Groq: "GROQ", Mistral: "MISTRAL", Gemini: "GEMINI", OpenRouter: "OPENROUTER", "Kilo Code": "KILO", "Z.ai": "ZAI", Cloudflare: "CLOUDFLARE", "GitHub Models": "GITHUB", "Agnes AI": "AGNES", AxForge: "AXFORGE", Cohere: "COHERE", LLM7: "LLM7", OVHcloud: "OVH", Cerebras: "CEREBRAS" };
for (const m of t.matchAll(/\{n:"([^"]+)",u:"[^"]+",k:"([^"]*)"/g)) { const k = dec(m[2]); if (k && ENV[m[1]]) console.log(`${ENV[m[1]]}_API_KEYS=${k}`); }
const cf = dec(/CF_ACCOUNT_ID_ENC\s*=\s*'([^']*)'/.exec(t)?.[1] ?? ""); if (cf) console.log(`CLOUDFLARE_ACCOUNT_ID=${cf}`);
