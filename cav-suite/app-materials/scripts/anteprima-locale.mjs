// Anteprima LOCALE per le prove visive (nessun servizio remoto): serve una cartella dist e finge le API di Supabase.
// Uso: node scripts/anteprima-locale.mjs <cartella-dist> [porta-sito=4173] [porta-api=4174]
// La build di prova va fatta con VITE_SUPABASE_URL=http://localhost:4174 (vedi README della prova nel report).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const [dist = "dist", pSito = "4173", pApi = "4174"] = process.argv.slice(2);
const UID = "00000000-0000-4000-8000-000000000001";
const giorni = (n) => new Date(Date.now() - n * 86400000).toISOString();
const mk = (i, titolo, materia, tag, o = {}) => ({
  id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, owner_id: i % 3 ? "00000000-0000-4000-8000-000000000002" : UID, titolo, descrizione: `Descrizione di ${titolo}`,
  materia, tag, visibilita: i % 4 ? "classe" : "istituto", sezione: i % 4 ? ["A", "B", "A"][i % 3] : null, file_path: "x", file_nome: `${titolo.replace(/\W+/g, "_")}.pdf`, mime: "application/pdf",
  dimensione: 120000 * (i + 1), versione: 1, download_count: i * 3, nascosto: false, in_evidenza: i === 1, created_at: giorni(i * 3), updated_at: giorni(i), voto_medio: i % 5, voti_count: i % 5 ? 3 : 0, commenti_count: i % 3, ...o });
const MATERIALI = [
  mk(1, "Appunti di sintassi dei casi", "Latino", ["sintassi", "casi"]),
  mk(2, "Versioni di Cesare commentate con traduzione e analisi del periodo", "Latino", ["cesare", "versioni"], { mime: "image/png", file_nome: "cesare.png" }),
  mk(3, "Epica omerica: schema", "Greco", ["epica", "omero"]),
  mk(4, "Limiti e derivate", "Matematica", ["analisi", "limiti"]),
  mk(5, "Kant e la Critica della ragion pura", "Filosofia", ["kant"]),
  mk(6, "Leopardi: Canti", "Italiano", ["leopardi", "poesia"]),
  mk(7, "La Rivoluzione francese", "Storia", ["rivoluzione"]),
  mk(8, "Ottica geometrica", "Fisica", ["ottica"]),
  mk(9, "Il Rinascimento", "Storia dell'arte", ["rinascimento"]),
  mk(10, "Reading comprehension", "Inglese", ["reading"], { mime: "text/plain", file_nome: "reading.txt" }),
  mk(11, "Lessico greco di base", "Greco", ["lessico"]),
  mk(12, "Grammatica latina: verbi", "Latino", ["verbi", "sintassi"], { file_nome: "verbi.docx", mime: "application/octet-stream" }),
];
const PROFILO = { id: UID, nome: "Giulia", cognome: "Rossi", sezione: "A", ruolo: "studente" };
const PUB = [{ id: "00000000-0000-4000-8000-000000000002", nome: "Marco", cognome_iniziale: "B.", sezione: "2A" }, { id: UID, nome: "Giulia", cognome_iniziale: "R.", sezione: "2A" }];
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json", ...cors }); res.end(JSON.stringify(body)); };

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (u.pathname === "/auth/v1/user") return json(res, 200, { id: UID, aud: "authenticated", role: "authenticated", email: "giulia.rossi@lcavour.it", user_metadata: {}, app_metadata: {}, created_at: giorni(30) });
  if (u.pathname.startsWith("/rest/v1/rpc/materiali_spazio")) return json(res, 200, { usato_utente: 3e6, quota_utente: 50e6, usato_totale: 1e8, tetto_totale: 1e9, max_file: 10e6 });
  if (u.pathname.startsWith("/rest/v1/rpc/")) return json(res, 200, []);
  const t = u.pathname.replace("/rest/v1/", "");
  const unico = (req.headers.accept || "").includes("pgrst.object");
  let rows = [];
  if (u.pathname.startsWith("/storage/v1/object/sign/")) return json(res, 200, { signedURL: `/object/sign/x?token=t` });
  if (u.pathname.startsWith("/storage/v1/object/")) { res.writeHead(200, { "content-type": "text/plain", ...cors }); return res.end("Testo di prova del materiale."); }
  if (t === "materiali_vista" || t === "materiali_materiali") rows = MATERIALI;
  else if (t === "audio_trascrizioni") rows = [{ id: "t1", updated_at: giorni(1), data: { id: "t1", name: "Lezione di storia: la Rivoluzione francese", date: giorni(1), dur: 94, chat: [],
    segs: [{ s: 0, e: 6, t: "Oggi parliamo della Rivoluzione francese e delle sue cause economiche e sociali." }, { s: 6, e: 14, t: "Il Terzo stato non aveva alcun peso politico, nonostante pagasse la maggior parte delle tasse." }, { s: 14, e: 22, t: "Nel 1789 gli Stati generali vengono convocati per la prima volta dopo oltre centosettant'anni." }] } }];
  else if (t === "mio_profilo") rows = [PROFILO];
  else if (t === "materiali_profili_pubblici") rows = PUB;
  if (t === "materiali_vista" && process.env.MOCK_N) {
    // prova di paginazione SIMULATA: tanti materiali con date uguali a gruppi di 7 (caso peggiore per un ordinamento instabile)
    const base = Date.now() - 86400000 * 400;
    rows = Array.from({ length: Number(process.env.MOCK_N) }, (_, i) => ({ ...MATERIALI[i % MATERIALI.length], id: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`, titolo: `Mat ${i}`, created_at: new Date(base + Math.floor(i / 7) * 3600000).toISOString() }));
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
    const off = Number(u.searchParams.get("offset") || 0), lim = Number(u.searchParams.get("limit") || 1000);
    rows = rows.slice(off, off + Math.min(lim, 1000));
  }
  const idq = u.searchParams.get("id");
  if (idq && idq.startsWith("eq.")) rows = rows.filter((r) => r.id === idq.slice(3));
  if (unico) return rows[0] ? json(res, 200, rows[0]) : json(res, 406, { code: "PGRST116", message: "0 rows" });
  if (u.pathname.startsWith("/rest/v1/")) return json(res, 200, rows);
  json(res, 404, {});
}).listen(Number(pApi));

const tipi = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json", ".png": "image/png" };
http.createServer((req, res) => {
  let p = path.join(dist, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = fs.existsSync(path.join(p, "index.html")) ? path.join(p, "index.html") : path.join(dist, "index.html");
  res.writeHead(200, { "content-type": tipi[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
}).listen(Number(pSito), () => console.log(`anteprima su http://localhost:${pSito} (API finta su ${pApi})`));
