import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApi } from './api.mjs'
import { FEEDS } from './feeds.mjs'

/** Passo da solo, senza Vite: `npm run build` e poi `npm start`. */
const root = fileURLToPath(new URL('..', import.meta.url)), dist = join(root, 'dist'), port = Number(process.env.PORT ?? 5180)
const api = createApi(process.env.PASSO_DB ?? join(root, 'data', 'passo.db'))
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const news = new Map()

createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin'); res.setHeader('x-frame-options', 'DENY')
  const path = req.url.split('?')[0], feed = FEEDS[/^\/api\/news\/(\w+)$/.exec(path)?.[1]]
  if (feed) {
    try {
      let hit = news.get(feed)
      if (!hit || Date.now() - hit.at > 900000) { const r = await fetch(feed, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(String(r.status)); news.set(feed, hit = { at: Date.now(), body: await r.text() }) }
      res.setHeader('content-type', 'application/xml; charset=utf-8'); return res.end(hit.body)
    } catch { res.statusCode = 502; return res.end() }
  }
  api.handle(req, res, () => {
    let file = dist
    try { file = normalize(join(dist, decodeURIComponent(path))) } catch { /* percorso illeggibile: pagina iniziale */ }
    if (!(file.startsWith(dist + sep) && existsSync(file) && statSync(file).isFile())) file = join(dist, 'index.html')
    res.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream')
    res.setHeader('cache-control', file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache')
    createReadStream(file).on('error', () => { res.statusCode = 404; res.end() }).pipe(res)
  })
}).listen(port, () => console.log(`Passo: http://localhost:${port}`))
