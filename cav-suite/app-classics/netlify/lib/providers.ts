// Generato dall'elenco provider di chiana-arena.html (SOLO nomi, URL e modelli: nessuna chiave).
// Nomi di modello NON verificati: se un modello non esiste il router lo mette in cooldown (404) e passa oltre.
// Override: <KEYENV>_MODELS / <KEYENV>_FAST_MODELS.
export type ProviderDef = { id: string; name: string; url: string; keyEnv: string; models: string[]; keyless?: boolean };
export const PROVIDERS: ProviderDef[] = [
 {
  "id": "nvidia",
  "name": "NVIDIA NIM",
  "url": "https://integrate.api.nvidia.com/v1",
  "keyEnv": "NVIDIA",
  "models": [
   "nvidia/nemotron-3-ultra-550b-a55b",
   "nvidia/nemotron-3.5-super-vl-120b-a12b",
   "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"
  ]
 },
 {
  "id": "groq",
  "name": "Groq",
  "url": "https://api.groq.com/openai/v1",
  "keyEnv": "GROQ",
  "models": [
   "openai/gpt-oss-120b",
   "qwen/qwen3.8-27b",
   "openai/gpt-oss-20b"
  ]
 },
 {
  "id": "mistral",
  "name": "Mistral",
  "url": "https://api.mistral.ai/v1",
  "keyEnv": "MISTRAL",
  "models": [
   "mistral-large-latest",
   "mistral-medium-latest",
   "mistral-small-latest"
  ]
 },
 {
  "id": "gemini",
  "name": "Gemini",
  "url": "https://generativelanguage.googleapis.com/v1beta/openai",
  "keyEnv": "GEMINI",
  "models": [
   "gemini-2.5-flash",
   "gemini-2.5-flash-lite"
  ]
 },
 {
  "id": "openrouter",
  "name": "OpenRouter",
  "url": "https://openrouter.ai/api/v1",
  "keyEnv": "OPENROUTER",
  "models": [
   "openrouter/free"
  ]
 },
 {
  "id": "kilo",
  "name": "Kilo Code",
  "url": "https://api.kilo.ai/api/gateway",
  "keyEnv": "KILO",
  "models": [
   "kilo-auto/free",
   "nvidia/nemotron-3.5-lightning:free"
  ],
  "keyless": true
 },
 {
  "id": "zai",
  "name": "Z.ai",
  "url": "https://api.z.ai/api/paas/v4",
  "keyEnv": "ZAI",
  "models": [
   "glm-4.7-flash",
   "glm-4.5-flash"
  ]
 },
 {
  "id": "cloudflare",
  "name": "Cloudflare",
  "url": "https://api.cloudflare.com/client/v4/accounts/{CF}/ai/v1",
  "keyEnv": "CLOUDFLARE",
  "models": [
   "@cf/openai/gpt-oss-120b",
   "@cf/zai-org/glm-4.7-flash",
   "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
  ]
 },
 {
  "id": "github",
  "name": "GitHub Models",
  "url": "https://models.github.ai/inference",
  "keyEnv": "GITHUB",
  "models": [
   "openai/gpt-4.1",
   "openai/gpt-4o",
   "meta/Llama-3.3-70B-Instruct"
  ]
 },
 {
  "id": "agnes",
  "name": "Agnes AI",
  "url": "https://apihub.agnes-ai.com/v1",
  "keyEnv": "AGNES",
  "models": [
   "agnes-2.5-flash"
  ]
 },
 {
  "id": "axforge",
  "name": "AxForge",
  "url": "https://api.axforge.ai/v1",
  "keyEnv": "AXFORGE",
  "models": [
   "qwen3.8-27b",
   "glm-5.3-flash",
   "qwen3.8-flash-next",
   "mimo-v2.6-flash"
  ]
 },
 {
  "id": "cohere",
  "name": "Cohere",
  "url": "https://api.cohere.ai/compatibility/v1",
  "keyEnv": "COHERE",
  "models": [
   "command-a-03-2025"
  ]
 },
 {
  "id": "llm7",
  "name": "LLM7",
  "url": "https://api.llm7.io/v1",
  "keyEnv": "LLM7",
  "models": [
   "gpt-oss-20b",
   "gpt-oss:20b",
   "codestral-latest"
  ],
  "keyless": true
 },
 {
  "id": "ovh",
  "name": "OVHcloud",
  "url": "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
  "keyEnv": "OVH",
  "models": [
   "gpt-oss-120b",
   "Meta-Llama-3_3-70B-Instruct",
   "Qwen3.5-397B-A17B"
  ],
  "keyless": true
 },
 {
  "id": "cerebras",
  "name": "Cerebras",
  "url": "https://api.cerebras.ai/v1",
  "keyEnv": "CEREBRAS",
  "models": [
   "gpt-oss-120b",
   "zai-glm-4.7",
   "gemma-4-31b"
  ]
 }
];
