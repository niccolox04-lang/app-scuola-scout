import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
// @ts-ignore il server è in JavaScript
import { createApi } from './server/api.mjs'
// @ts-ignore
import { FEEDS } from './server/feeds.mjs'

// Con un antivirus o una rete scolastica in mezzo, Node deve fidarsi anche dei certificati del sistema.
if (tls.setDefaultCACertificates) tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])])

const proxy = Object.fromEntries(Object.entries(FEEDS as Record<string, string>).map(([id, url]) => { const u = new URL(url); return [`/api/news/${id}`, { target: u.origin, changeOrigin: true, rewrite: () => u.pathname }] }))
/** `npm run prove`: altro indirizzo (127.0.0.1:5190) e altro archivio, così le prove non toccano i dati veri. */
const dbFile = (mode: string) => fileURLToPath(new URL(mode === 'prove' ? './data/prove/passo.db' : './data/passo.db', import.meta.url))
/** In sviluppo account e gruppi girano dentro Vite; da solo l'app usa server/index.mjs. */
const cloud = (mode: string): Plugin => {
  let api: { handle: Connect.NextHandleFunction } | undefined
  const use = (s: { middlewares: Connect.Server }) => { s.middlewares.use((q, r, n) => (api ??= createApi(dbFile(mode))).handle(q, r, n)) }
  return { name: 'passo-cloud', configureServer: use, configurePreviewServer: use }
}

export default defineConfig(({ mode }) => ({
  cacheDir: mode === 'prove' ? 'node_modules/.vite-prove' : undefined,
  server: { proxy, watch: { ignored: ['**/data/**/*.db*'] } }, preview: { proxy },
  plugins: [cloud(mode), react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icon.svg', 'icon-180.png'],
    workbox: { navigateFallbackDenylist: [/^\/api\//], globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    manifest: {
      name: 'Passo, il sentiero scout', short_name: 'Passo', lang: 'it', start_url: '/', display: 'standalone',
      description: 'Il sentiero scout, dal branco alla comunità capi, con il calendario del tuo gruppo.', background_color: '#ffc629', theme_color: '#ffc629',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
  })],
}))
