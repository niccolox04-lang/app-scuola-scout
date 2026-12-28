// CAV Admin Center — pannello amministrativo. Legge i dati da Supabase con la sessione dell'Hub (nessuna chiave privata nel browser).
// Letture: funzioni admin_center_* (migrazione 023) + admin_utenti / admin_statistiche / materiali_statistiche (gia' presenti).
// Scritture: solo admin_imposta_stato (ruolo/sospensione), sempre con conferma. Nessuna operazione distruttiva.
(function () {
  "use strict";
  var CFG = { URL: "https://leiulwaaexzixkiemamq.supabase.co", KEY: "sb_publishable_ST9eYkxiX5l8q9v3SOlp4w_4Xqek_aL", HUB: "./" };
  var sb = window.supabase.createClient(CFG.URL, CFG.KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var num = function (n) { return n == null ? "—" : Number(n).toLocaleString("it-IT"); };
  var data = {}, caricato = {}, mancaMigrazione = false, ricercaIndice = [], myId = null;

  // ---------- Conoscenza statica (documentazione verificata nel codice e su Supabase il 06/12/2026) ----------
  var AREE = [
    { id: "dashboard", nome: "Dashboard generale", icona: "🏠", kw: "stato panoramica riepilogo attenzione" },
    { id: "utenti", nome: "Utenti e accessi", icona: "👥", kw: "utenti classi ruoli sessioni sospensioni email" },
    { id: "ai", nome: "Intelligenza artificiale", icona: "🤖", kw: "ai provider chiavi modelli fallback quote groq" },
    { id: "attivita", nome: "Attività e statistiche", icona: "📈", kw: "attività statistiche arena audio classics uso" },
    { id: "materiali", nome: "Materiali e contenuti", icona: "🗂️", kw: "materiali file download segnalazioni" },
    { id: "storage", nome: "Storage e file", icona: "💾", kw: "storage spazio quota file orfani upload compressione 800 mb" },
    { id: "app", nome: "Applicazioni", icona: "🧩", kw: "app arena audio classics materials edge functions" },
    { id: "sicurezza", nome: "Sicurezza e autorizzazioni", icona: "🛡️", kw: "sicurezza rls policy privilegi funzioni" },
    { id: "database", nome: "Database tecnico", icona: "🗄️", kw: "database tabelle viste schemi dipendenze" },
    { id: "log", nome: "Log e diagnostica", icona: "🧾", kw: "log errori diagnostica audit" }
  ];
  var GUIDA = {
    dashboard: { c: "Il riepilogo di tutta la suite: utenti, AI, chiavi, contenuti, sicurezza.", s: "Capire in 10 secondi se qualcosa richiede attenzione.", q: "Ogni giorno, e dopo ogni modifica importante.", m: "Niente: è solo lettura.", n: "—", e: "Nessuna." },
    utenti: { c: "Account registrati, classe, ruolo, sospensioni e sessioni di passaggio tra le app.", s: "Verificare chi ha accesso e gestire ruoli e sospensioni.", q: "A inizio anno e quando uno studente segnala problemi di accesso.", m: "Ruolo (studente/docente/admin) e sospensione, con conferma.", n: "Non modificare direttamente core.profili dal Table Editor.", e: "Sospendere revoca subito le sessioni dell'utente: viene espulso da tutte le app. Declassare un admin gli toglie questo pannello." },
    ai: { c: "Provider AI, chiavi (solo stato, mai i valori), modelli, consumi ed errori.", s: "Sapere se l'assistente funziona per gli studenti e quale provider risponde.", q: "Ogni settimana e quando gli studenti segnalano che l'AI non risponde.", m: "Nulla da qui. Le chiavi si gestiscono dal Dashboard Supabase seguendo la procedura indicata.", n: "Non cancellare righe di ai.chiavi (si disattivano) e non esporre mai i segreti del Vault.", e: "Disattivare tutte le chiavi spegne l'AI in tutte e quattro le app." },
    attivita: { c: "Uso aggregato delle app: risultati, trascrizioni, tutor, chat, materiali.", s: "Capire cosa viene usato davvero. I dati sono solo conteggi, senza nomi di studenti.", q: "Una volta al mese o prima di decidere cosa migliorare.", m: "Niente.", n: "—", e: "Nessuna." },
    materiali: { c: "Biblioteca condivisa: numero di file, spazio, download, segnalazioni.", s: "Controllare i contenuti caricati e le segnalazioni da moderare.", q: "Ogni settimana, o quando arrivano segnalazioni.", m: "La moderazione si fa in CAV Materials (area admin).", n: "Non eliminare file dal bucket Storage a mano: i riferimenti nel database resterebbero orfani.", e: "—" },
    storage: { c: "Spazio occupato dai file di Materials rispetto alla soglia di 800 MB (Storage del piano Free: 1 GB), uso per utente, formati, file orfani, upload falliti e stato della pulizia.", s: "Evitare di esaurire lo spazio e individuare utenti o file anomali.", q: "Ogni settimana; subito se compare un avviso.", m: "Niente da qui: pulizia e limiti si gestiscono con le procedure in GUIDA-STORAGE.md.", n: "Non cancellare file dal bucket a mano: i record nel database resterebbero senza file.", e: "Oltre 800 MB gli upload vengono rifiutati per tutti." },
    app: { c: "Le quattro app, le Edge Functions e le tabelle che usano.", s: "Sapere quale parte del sistema serve a cosa.", q: "Quando qualcosa non funziona in una singola app.", m: "Niente da qui.", n: "Non rinominare tabelle o funzioni: le app le chiamano per nome.", e: "—" },
    sicurezza: { c: "Controlli automatici su RLS, policy, privilegi delle funzioni e viste.", s: "Trovare configurazioni pericolose e capire come correggerle.", q: "Dopo ogni migrazione e almeno una volta al mese.", m: "Niente da qui: le correzioni sono procedure da eseguire con autorizzazione.", n: "Non disattivare RLS e non concedere privilegi ad anon per «far funzionare» qualcosa.", e: "Un privilegio sbagliato può esporre dati degli studenti." },
    database: { c: "Catalogo di tutti gli schemi, tabelle, viste e funzioni con descrizione, accessi e dipendenze.", s: "Orientarsi nel Table Editor e sapere cosa si può toccare.", q: "Quando devi cercare un dato o capire un oggetto.", m: "Niente da qui.", n: "Non spostare, rinominare o cancellare oggetti per ordine estetico.", e: "Una vista o tabella rimossa può rompere app e funzioni." },
    log: { c: "Ultimi errori AI, sessioni revocate, eventi di autenticazione.", s: "Diagnosticare problemi recenti.", q: "Quando qualcosa non va.", m: "Niente.", n: "—", e: "Nessuna." }
  };
  var PROVIDERS = [ // dal codice (providers.ts). ok = modello provato dal vivo il 06/12/2026
    { id: "NVIDIA", n: "NVIDIA NIM", m: [["nvidia/nemotron-3-ultra-550b-a55b", 1], ["nvidia/nemotron-3.5-super-vl-120b-a12b", 1], ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", 1]] },
    { id: "GROQ", n: "Groq", m: [["openai/gpt-oss-120b", 1], ["qwen/qwen3.8-27b", 1], ["openai/gpt-oss-20b", 1]] },
    { id: "MISTRAL", n: "Mistral", m: [["mistral-large-latest", 0], ["mistral-medium-latest", 0], ["mistral-small-latest", 0]], nota: "Chiave valida ma serve un abbonamento." },
    { id: "GEMINI", n: "Gemini", m: [["gemini-2.5-flash", null], ["gemini-2.5-flash-lite", null]], nota: "Unico provider con visione (foto di appunti). Nessuna chiave inserita." },
    { id: "OPENROUTER", n: "OpenRouter", m: [["openrouter/free", 1]] },
    { id: "KILO", n: "Kilo Code", m: [["kilo-auto/free", 0], ["nvidia/nemotron-3.5-lightning:free", 0]], nota: "Token non valido (401)." },
    { id: "ZAI", n: "Z.ai", m: [["glm-4.7-flash", 0], ["glm-4.5-flash", 1]], nota: "glm-4.7-flash ha dato limite di richieste (429) durante la prova." },
    { id: "CLOUDFLARE", n: "Cloudflare", m: [["@cf/openai/gpt-oss-120b", 1], ["@cf/zai-org/glm-4.7-flash", 1], ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", 1]] },
    { id: "GITHUB", n: "GitHub Models", m: [["openai/gpt-4.1", null], ["openai/gpt-4o", null], ["meta/Llama-3.3-70B-Instruct", null]] },
    { id: "AGNES", n: "Agnes AI", m: [["agnes-2.5-flash", 1]] },
    { id: "AXFORGE", n: "AxForge", m: [["qwen3.8-27b", 0], ["glm-5.3-flash", 0], ["qwen3.8-flash-next", 0], ["mimo-v2.6-flash", 0]], nota: "Serve una carta sulla loro console (402)." },
    { id: "COHERE", n: "Cohere", m: [["command-a-03-2025", null]] },
    { id: "LLM7", n: "LLM7", m: [["gpt-oss-20b", null], ["gpt-oss:20b", null], ["codestral-latest", null]], nota: "Senza chiave: attivo solo con AI_ENABLE_KEYLESS=1." },
    { id: "OVH", n: "OVHcloud", m: [["gpt-oss-120b", null], ["Meta-Llama-3_3-70B-Instruct", null], ["Qwen3.5-397B-A17B", null]], nota: "Senza chiave: attivo solo con AI_ENABLE_KEYLESS=1." },
    { id: "CEREBRAS", n: "Cerebras", m: [["gpt-oss-120b", null], ["zai-glm-4.7", null], ["gemma-4-31b", null]] }
  ];
  var EDGE = [ // stato dichiarato nella documentazione di progetto al 09/12/2026; non leggibile dal database
    { nome: "ai", v: "3", jwt: true, app: "Arena, Audio, Classics, Materials", f: "Endpoint AI unico: controlla utente @lcavour.it e accesso attivo, quota 60/h, sceglie provider e chiave, registra l'uso.", usa: "ai.chiavi, ai.utilizzo, Vault, public.ai_* (RPC)" },
    { nome: "trascrivi", v: "2", jwt: true, app: "Audio", f: "Trascrizione di registrazioni audio.", usa: "public.audio_trascrizioni" },
    { nome: "sessione-scambia", v: "2", jwt: false, app: "Tutte le app", f: "Scambia il codice con una sessione. Senza JWT perché chiamata prima dell'accesso; protetta da CAV_SERVER_KEY.", usa: "core.passaggi, core.app_sessions" },
    { nome: "materiali-carica", v: "1", jwt: true, app: "Materials", f: "Unico percorso di caricamento e cancellazione file (Storage privato).", usa: "storage.objects, public.materiali_*" },
    { nome: "materiali-pulizia", v: "1", jwt: false, app: "Materials", f: "Pulizia dei file orfani; protetta da chiave server.", usa: "storage.objects, public.materiali_*" },
    { nome: "sessione-crea", v: "1", jwt: true, app: "(solo rollback 029)", f: "Vecchio percorso di accesso: non eliminare finché serve il rollback.", usa: "core.app_sessions" }
  ];

  var APPS = [
    { id: "arena", nome: "CAV Arena", url: "https://cav-arena-ucl4.netlify.app", t: "arena_* (5 tabelle)", d: "Verifiche, quiz e allenamento." },
    { id: "audio", nome: "CAV Audio", url: "https://cav-audio.netlify.app", t: "audio_trascrizioni", d: "Trascrizione di registrazioni e assistente AI." },
    { id: "classics", nome: "CAV Classics", url: "https://cav-classics.netlify.app", t: "classics_* (14 tabelle)", d: "Greco e latino: esercizi, tutor, gruppi." },
    { id: "materials", nome: "CAV Materials", url: "https://cav-materials.netlify.app", t: "materiali_* (11 tabelle) + Storage", d: "Materiali didattici condivisi." }
  ];
  // RPC chiamate dal frontend (verificato con ricerca nel codice il 06/12/2026) e dalle Edge Functions
  var RPC_FE = "admin_imposta_stato admin_segnalazioni admin_statistiche admin_tutor_lista admin_tutor_stato admin_utenti chat_messages close_chat close_group create_group elimina_il_mio_account export_my_data group_info group_members_list group_messages_list group_vocab_add group_vocab_list group_vocab_remove join_group leave_group list_tutors logout_globale materiali_statistiche my_chats my_groups regen_group_code registra_download remove_group_member report_chat report_group_message send_group_message send_message set_contact_ok set_group_alias start_chat".split(" ");
  var RPC_EDGE = "ai_chiave_esito ai_chiavi_attive ai_quota_ora ai_registra_uso passaggio_consuma sessione_crea sessione_valida sessione_revoca sessioni_revoca_utente".split(" ");
  var SOLO_SERVER = { "ai.chiavi": 1, "ai.provider": 1, "ai.utilizzo": 1, "core.app_sessions": 1, "core.passaggi": 1 };
  var EDGE_TAB = { "ai.chiavi": 1, "ai.provider": 1, "ai.utilizzo": 1, "core.app_sessions": 1, "core.passaggi": 1, "core.profili": 1 };
  var DESC = {
    "core.profili": ["Hub · tutte", "Profilo di ogni utente: nome, cognome, classe (anno e sezione), ruolo, sospensione.", "critica"],
    "core.sezioni": ["Hub", "Elenco delle sezioni valide (A, B, C…).", "media"],
    "core.app_sessions": ["Hub · tutte", "Sessioni di accesso alle app (creazione, scadenza, revoca).", "critica"],
    "core.passaggi": ["Hub · tutte", "Codici monouso (solo impronta) per passare dall'Hub a un'app, validi 60 secondi.", "alta"],
    "ai.provider": ["AI · tutte", "Elenco dei provider AI conosciuti e se sono attivi.", "alta"],
    "ai.chiavi": ["AI · tutte", "Chiavi dei provider: contiene solo il riferimento al Vault, mai il valore.", "critica"],
    "ai.utilizzo": ["AI · tutte", "Registro di ogni richiesta AI (app, provider, esito). Alimenta le quote orarie.", "alta"],
    "public.valutazioni_suite": ["Suite", "Voti a stelle e commenti degli utenti per ciascuna app.", "media"],
    "public.audio_trascrizioni": ["Audio", "Trascrizioni salvate per utente (testo e segmenti in formato JSON).", "alta"],
    "public.arena_risultati": ["Arena", "Risultati delle verifiche: punteggio, risposte corrette, durata.", "alta"],
    "public.arena_set_verifiche": ["Arena", "Set di domande/verifiche creati dagli utenti.", "alta"],
    "public.arena_valutazioni": ["Arena", "Valutazioni dell'app Arena.", "bassa"],
    "public.arena_eventi_valutazione": ["Arena", "Eventi collegati alle valutazioni (quando mostrare il popup).", "bassa"],
    "public.arena_consensi": ["Arena", "Consensi privacy registrati.", "media"],
    "public.classics_stato": ["Classics", "Stato di studio dell'utente (progressi, ripetizioni) in JSON.", "alta"],
    "public.classics_tutor": ["Classics", "Profili degli studenti tutor e stato di approvazione.", "alta"],
    "public.classics_conversazioni": ["Classics", "Chat uno-a-uno tra studente e tutor.", "alta"],
    "public.classics_messaggi": ["Classics", "Messaggi delle chat. Accessibile solo tramite funzioni.", "alta"],
    "public.classics_gruppi": ["Classics", "Gruppi di studio.", "media"],
    "public.classics_segnalazioni_chat": ["Classics", "Segnalazioni di chat da moderare.", "alta"],
    "public.materiali_materiali": ["Materials", "Un record per ogni materiale caricato (titolo, materia, file, visibilità).", "critica"],
    "public.materiali_segnalazioni": ["Materials", "Segnalazioni dei materiali da moderare.", "alta"],
    "public.materiali_profili_pubblici": ["Materials", "Vista con nome e iniziale del cognome degli autori. SECURITY DEFINER; la correzione 031 la lega all'accesso attivo (preparata, non applicata).", "alta"],
    "public.materiali_vista": ["Materials", "Vista dei materiali con voti e commenti aggregati.", "media"],
    "public.mio_profilo": ["Hub · tutte", "Vista del profilo dell'utente che sta usando l'app.", "alta"]
  };
  var PREF = { arena_: "Arena", audio_: "Audio", classics_: "Classics", materiali_: "Materials" };
  var VIEW_SCHEMA = { arena: 1, audio: 1, classics: 1, materials: 1 };
  var ATTESE_SENZA_POLICY = { "ai.chiavi": 1, "ai.provider": 1, "ai.utilizzo": 1, "core.app_sessions": 1, "core.passaggi": 1 };

  // ---------- Utilità ----------
  function st(t, c) { return '<span class="st ' + c + '">' + esc(t) + "</span>"; }
  function kpi(l, v, sub, c) { return '<div class="k ' + (c || "") + '"><small>' + esc(l) + "</small><b>" + esc(v) + "</b><span>" + esc(sub || "") + "</span></div>"; }
  function box(t, body, nota) { return '<section class="box"><h2>' + esc(t) + (nota ? "<small>" + esc(nota) + "</small>" : "") + "</h2>" + body + "</section>"; }
  function bytes(b) { if (b == null) return "—"; b = Number(b); if (b < 1024) return b + " B"; if (b < 1048576) return (b / 1024).toFixed(0) + " KB"; return (b / 1048576).toFixed(1) + " MB"; }
  function ora(d) { return d ? new Date(d).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "mai"; }
  function barre(rows, k, v) { var m = Math.max.apply(null, rows.map(function (r) { return Number(r[v]) || 0; }).concat([1])); return rows.length ? rows.map(function (r) { return '<div class="bar-h"><span>' + esc(r[k]) + "</span><i style=\"width:" + Math.max(2, (Number(r[v]) / m) * 100) + '%"></i><b>' + num(r[v]) + "</b></div>"; }).join("") : '<p class="vuoto">Nessun dato nel periodo.</p>'; }
  function guida(id) { var g = GUIDA[id]; return '<details class="guida" open><summary>ℹ️ Guida a quest\'area</summary><div class="g"><div><b>Cosa contiene</b>' + esc(g.c) + "</div><div><b>A cosa serve</b>" + esc(g.s) + "</div><div><b>Quando controllarla</b>" + esc(g.q) + '</div><div class="si"><b>Cosa puoi modificare</b>' + esc(g.m) + '</div><div class="no"><b>Cosa non devi toccare</b>' + esc(g.n) + "</div><div><b>Conseguenze</b>" + esc(g.e) + "</div></div></details>"; }
  function tabella(cols, rows) { if (!rows.length) return '<p class="vuoto">Nessun dato.</p>'; return '<div class="scroll"><table><thead><tr>' + cols.map(function (c) { return "<th>" + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"; }
  function avvisoMig() { return '<div class="avviso warn">⚠️ Le funzioni di lettura <b>admin_center_*</b> non sono ancora presenti su Supabase (migrazione <code>023_admin_center.sql</code> non applicata). Finché non viene applicata, questa area non può mostrare dati reali. Nessun valore viene inventato.</div>'; }

  async function rpc(nome, args) {
    var r = await sb.rpc(nome, args || {});
    if (r.error) { var m = String(r.error.message || ""); if (r.error.code === "PGRST202" || r.error.code === "42883" || /Could not find the function/i.test(m)) { mancaMigrazione = true; return { mancante: true }; } return { errore: m }; }
    return { dati: r.data };
  }
  async function carica(chiave, nome, forza) {
    if (caricato[chiave] && !forza) return data[chiave];
    var r = await rpc(nome); data[chiave] = r; if (!r.errore) caricato[chiave] = Date.now(); return r;
  }

  // ---------- Regole di attenzione (calcolate sui dati reali) ----------
  function problemi() {
    var out = [], p = data.pan && data.pan.dati, a = data.ai && data.ai.dati, s = data.sic && data.sic.dati;
    if (mancaMigrazione) out.push({ l: "bad", t: "Migrazione 023 non applicata", d: "Il pannello non può leggere AI, sicurezza, database e attività. Va applicata (solo funzioni di lettura) dopo la tua autorizzazione.", a: "sicurezza" });
    if (p) {
      if (!p.utenti.admin) out.push({ l: "warn", t: "Nessun amministratore nei profili", d: "Nessun profilo ha il ruolo admin.", a: "utenti" });
      if (p.utenti.totale > p.utenti.email_confermate) out.push({ l: "warn", t: (p.utenti.totale - p.utenti.email_confermate) + " utenti con email non confermata", d: "Non potranno usare l'AI (la funzione richiede email @lcavour.it confermata).", a: "utenti" });
      if (p.utenti.senza_classe) out.push({ l: "info", t: p.utenti.senza_classe + " utenti senza classe completa", d: "Anno o sezione mancanti: la scelta della classe è obbligatoria nell'Hub.", a: "utenti" });
      if (p.senza_profilo) out.push({ l: "bad", t: p.senza_profilo + " account senza profilo", d: "Esistono account di accesso senza riga in core.profili: non possono entrare nelle app.", a: "utenti" });
      if (p.utenti.sospesi) out.push({ l: "info", t: p.utenti.sospesi + " utenti sospesi", d: "Sono sospesi e non possono accedere.", a: "utenti" });
      if (p.chiavi_ai.attive === 0) out.push({ l: "bad", t: "Nessuna chiave AI attiva", d: "L'assistente non può funzionare in nessuna app.", a: "ai" });
      else if (p.ai.richieste_7g === 0) out.push({ l: "info", t: "L'AI non è ancora stata usata", d: "Le chiavi sono configurate (" + p.chiavi_ai.attive + " attive) ma non risultano richieste registrate: il funzionamento reale non è ancora provato.", a: "ai" });
      if (p.ai.richieste_24h > 0 && p.ai.errori_24h / p.ai.richieste_24h > 0.3) out.push({ l: "warn", t: "Molti errori AI nelle ultime 24 ore", d: p.ai.errori_24h + " su " + p.ai.richieste_24h + " richieste.", a: "log" });
    }
    if (a) {
      a.provider.forEach(function (x) { if (x.chiavi_in_errore) out.push({ l: "warn", t: "Chiavi in errore su " + x.nome, d: x.chiavi_in_errore + " chiavi con 5 o più errori consecutivi: il router le salta.", a: "ai" }); });
      if (a.utenti_al_limite_ora) out.push({ l: "info", t: a.utenti_al_limite_ora + " utenti al limite orario AI", d: "Hanno raggiunto " + a.quota_oraria + " richieste nell'ultima ora.", a: "ai" });
    }
    if (s) controlliSicurezza(s).forEach(function (c) { if (c.l === "bad" || c.l === "warn") out.push({ l: c.l, t: c.t, d: c.d, a: "sicurezza" }); });
    return out;
  }

  function controlliSicurezza(s) {
    var c = [], nonRls = s.tabelle.filter(function (t) { return !t.rls; });
    c.push(nonRls.length ? { l: "bad", t: nonRls.length + " tabelle senza RLS", d: "Senza Row Level Security chiunque abbia i privilegi legge tutte le righe: " + nonRls.map(function (t) { return t.schema + "." + t.nome; }).join(", "), p: "Attivare RLS e creare policy prima di qualsiasi altra operazione: alter table <schema>.<tabella> enable row level security;" } : { l: "ok", t: "Tutte le tabelle hanno RLS attivo", d: s.tabelle.length + " tabelle controllate negli schemi public, core, ai." });
    var esposte = s.tabelle.filter(function (t) { return t.rls && t.policy === 0 && (t.auth_select || t.auth_scrittura || t.anon_select); });
    c.push(esposte.length ? { l: "warn", t: esposte.length + " tabelle senza policy ma con privilegi", d: esposte.map(function (t) { return t.schema + "." + t.nome; }).join(", "), p: "Verificare se devono davvero essere accessibili e aggiungere policy, oppure revocare i privilegi." } : { l: "ok", t: "Nessuna tabella senza policy risulta accessibile a utenti o anonimi", d: "Con RLS attivo e nessuna policy la tabella è raggiungibile solo dal server." });
    var anonT = s.tabelle.filter(function (t) { return t.anon_select; });
    c.push(anonT.length ? { l: "bad", t: anonT.length + " tabelle leggibili da utenti anonimi", d: anonT.map(function (t) { return t.schema + "." + t.nome; }).join(", "), p: "Revocare select da anon." } : { l: "ok", t: "Nessuna tabella leggibile da utenti anonimi", d: "" });
    var anonF = s.funzioni.filter(function (f) { return f.anon_exec && f.secdef; });
    c.push(anonF.length ? { l: "warn", t: anonF.length + " funzioni con privilegi elevati eseguibili da anonimi", d: anonF.map(function (f) { return f.schema + "." + f.nome; }).join(", ") + ". Funzioni SECURITY DEFINER girano con i diritti del proprietario: se eseguibili da chiunque, devono validare tutto da sole.", p: "Controllare se la funzione è un trigger (in tal caso non serve execute a anon) e, con autorizzazione, eseguire: revoke execute on function <schema>.<funzione>(<argomenti>) from public, anon;" } : { l: "ok", t: "Nessuna funzione con privilegi elevati eseguibile da anonimi", d: "" });
    var sp = s.funzioni.filter(function (f) { return f.secdef && !f.search_path_fissato; });
    c.push(sp.length ? { l: "warn", t: sp.length + " funzioni SECURITY DEFINER senza search_path fissato", d: sp.map(function (f) { return f.schema + "." + f.nome; }).join(", "), p: "alter function ... set search_path = '';" } : { l: "ok", t: "Tutte le funzioni con privilegi elevati hanno search_path fissato", d: "" });
    var ae = s.funzioni.filter(function (f) { return f.secdef && f.auth_exec; });
    c.push({ l: "info", t: ae.length + " funzioni con privilegi elevati eseguibili dagli utenti autenticati", d: "È normale: sono le funzioni che le app chiamano (chat, gruppi, materiali, admin). Ognuna deve controllare da sola chi è l'utente. Le funzioni admin_* e admin_center_* restituiscono errore o NULL se non sei admin.", p: "Nessun intervento, salvo rivedere periodicamente l'elenco nel Database tecnico." });
    var vd = s.viste.filter(function (v) { return !v.security_invoker && (v.auth_select || v.anon_select); });
    c.push(vd.length ? { l: "warn", t: vd.length + " viste accessibili che ignorano la RLS (SECURITY DEFINER)", d: vd.map(function (v) { return v.schema + "." + v.nome; }).join(", ") + ". La vista legge con i diritti del proprietario: deve esporre solo dati non sensibili.", p: "Verificare le colonne esposte (per materiali_profili_pubblici: solo nome e iniziale del cognome) oppure ricrearla con security_invoker = true." } : { l: "ok", t: "Tutte le viste accessibili rispettano la RLS", d: "" });
    c.push({ l: "info", t: "Protezione contro le password compromesse: non verificabile da qui", d: "È un'impostazione di Supabase Auth che il pannello non può leggere.", p: "Dashboard Supabase → Authentication → Providers → Email → attivare «Prevent use of leaked passwords»." });
    c.push({ l: "info", t: "Segreti delle Edge Functions: non verificabili da qui", d: "I nomi dei segreti (es. COOKIE_SECRET, ALLOWED_ORIGINS) si vedono solo nel Dashboard.", p: "Dashboard Supabase → Edge Functions → Secrets." });
    return c;
  }

  // ---------- Aree ----------
  var VISTE = {};

  VISTE.dashboard = async function () {
    var r = await Promise.all([carica("pan", "admin_center_panoramica", true), carica("ai", "admin_center_ai", true), carica("sic", "admin_center_sicurezza", true)]);
    var p = data.pan.dati, h = "";
    if (mancaMigrazione) h += avvisoMig();
    if (data.pan.errore) h += '<div class="avviso bad">Errore nel leggere i dati: ' + esc(data.pan.errore) + "</div>";
    if (p) {
      var a = data.ai.dati, kai = p.chiavi_ai.attive > 0 ? (p.ai.richieste_7g > 0 && p.ai.errori_24h > p.ai.richieste_24h * 0.3 ? "warn" : "ok") : "bad";
      h += '<div class="kpi">' +
        kpi("Utenti registrati", num(p.utenti.totale), p.utenti.studenti + " studenti · " + p.utenti.docenti + " docenti · " + p.utenti.admin + " admin") +
        kpi("Email confermate", num(p.utenti.email_confermate) + "/" + num(p.utenti.totale), "attivi negli ultimi 7 giorni: " + p.utenti.attivi_7g, p.utenti.email_confermate < p.utenti.totale ? "warn" : "ok") +
        kpi("Sessioni attive", num(p.sessioni.attive), p.sessioni.revocate + " revocate · " + p.sessioni.scadute + " scadute") +
        kpi("Chiavi AI attive", num(p.chiavi_ai.attive) + "/" + num(p.chiavi_ai.totali), p.chiavi_ai.provider_con_chiavi_attive + " provider con almeno una chiave", kai) +
        kpi("Richieste AI (24 h)", num(p.ai.richieste_24h), p.ai.errori_24h + " errori · 7 giorni: " + p.ai.richieste_7g, p.ai.errori_24h ? "warn" : "") +
        kpi("Contenuti", num(p.contenuti.materiali), "materiali · " + p.contenuti.arena_risultati + " risultati Arena · " + p.contenuti.audio_trascrizioni + " trascrizioni") + "</div>";
    }
    var pr = problemi();
    h += box("Richiede attenzione", pr.length ? '<ul class="attn">' + pr.map(function (x) { return '<li class="' + x.l + '"><span>' + (x.l === "bad" ? "🔴" : x.l === "warn" ? "🟡" : "🔵") + "</span><div><b>" + esc(x.t) + "</b><p>" + esc(x.d) + '</p></div><a class="cav-btn cav-btn--ghost cav-btn--small" href="#' + x.a + '">Apri</a></li>'; }).join("") + "</ul>" : '<p class="vuoto">✅ Nessun problema rilevato dai controlli automatici.</p>', pr.length + " segnalazioni");
    if (p && p.per_classe.length) h += box("Utenti per classe", barre(p.per_classe.map(function (c) { return { k: (c.anno || "?") + "ª " + (c.sezione || "?"), n: c.n }; }), "k", "n"));
    h += box("Come leggere questo pannello", "<p style=\"margin:0;line-height:1.6;color:var(--cav-muted)\">I numeri vengono letti da Supabase quando apri la pagina o premi <b>Aggiorna</b>; nulla è simulato. Un valore a zero significa che quel dato è davvero a zero. Le aree a sinistra spiegano cosa contengono e cosa non toccare.</p>");
    return h;
  };

  VISTE.utenti = async function () {
    await carica("pan", "admin_center_panoramica");
    var p = data.pan.dati, h = guida("utenti");
    if (p) h += '<div class="kpi">' + kpi("Utenti", num(p.utenti.totale), "") + kpi("Email confermate", num(p.utenti.email_confermate), "", p.utenti.email_confermate < p.utenti.totale ? "warn" : "ok") + kpi("Sospesi", num(p.utenti.sospesi), "") + kpi("Nuovi (7 giorni)", num(p.utenti.nuovi_7g), "") + kpi("Attivi (7 giorni)", num(p.utenti.attivi_7g), "ultimo accesso") + kpi("Sessioni attive", num(p.sessioni.attive), p.sessioni.revocate + " revocate") + "</div>";
    else if (mancaMigrazione) h += avvisoMig();
    h += box("Elenco utenti", '<div class="filtri"><input id="uc" placeholder="Cerca nome, cognome o email" aria-label="Cerca utenti"><select id="ua" aria-label="Anno"><option value="">Tutti gli anni</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select><select id="ur" aria-label="Ruolo"><option value="">Tutti i ruoli</option><option>studente</option><option>docente</option><option>admin</option></select><select id="us" aria-label="Stato"><option value="">Tutti gli stati</option><option value="a">Attivi</option><option value="s">Sospesi</option></select><select id="uk" aria-label="Anomalie"><option value="">Nessun filtro anomalie</option><option value="pc">Senza classe (anno)</option><option value="ps">Senza sezione</option><option value="n7">Registrati negli ultimi 7 giorni</option><option value="ne">Email non confermata (serve 031)</option><option value="mai">Mai entrati (serve 031)</option><option value="ses">Con sessioni attive (serve 031)</option></select></div><div id="ulist"><p class="vuoto">Caricamento…</p></div>', "dati personali: solo per amministratori");
    h += box("Errori di autenticazione", mancaMigrazione ? '<p class="vuoto">Disponibile dopo la migrazione 023 (vedi Log e diagnostica).</p>' : '<p style="margin:0;color:var(--cav-muted)">Gli eventi di autenticazione recenti sono nell\'area <a href="#log">Log e diagnostica</a>. Il registro di Supabase Auth non contiene sempre i tentativi falliti: per quelli usa Dashboard → Authentication → Logs.</p>');
    setTimeout(listaUtenti, 0);
    return h;
  };

  // Elenco utenti: usa la v2 (migrazione 031). Se la funzione manca o lo schema PostgREST non è ancora ricaricato,
  // riprova una volta dopo 3 s; poi usa la v1 per un minuto e riprova la v2 dopo. Un errore temporaneo non disattiva la v2.
  var MSG_V2 = 'Email confermata, ultimo accesso e sessioni attive non sono disponibili: serve la migrazione <code>031</code> (funzione <code>admin_center_utenti2</code>) e il ricaricamento dello schema di Supabase. Finché manca, queste colonne e i filtri relativi sono disabilitati: nessun valore inventato.';
  var v2MancanteDal = 0;
  var pausa = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
  var funzioneMancante = function (e) { return !!e && (e.code === "PGRST202" || e.code === "42883" || /Could not find the function/i.test(String(e.message || ""))); };
  async function chiamaUtenti(args) {
    if (!v2MancanteDal || Date.now() - v2MancanteDal > 60000) {
      var r = await sb.rpc("admin_center_utenti2", args);
      if (r.error && funzioneMancante(r.error)) { await pausa(3000); r = await sb.rpc("admin_center_utenti2", args); }
      if (!r.error) { v2MancanteDal = 0; return { data: r.data, v2: true }; }
      if (!funzioneMancante(r.error)) return { error: r.error };
      v2MancanteDal = Date.now();
    }
    var r1 = await sb.rpc("admin_center_utenti", args);
    if (r1.error) return { error: r1.error };
    return { data: r1.data, v2: false, avviso: MSG_V2 };
  }
  async function listaUtenti() {
    var el = $("#ulist"); if (!el) return;
    var cerca = $("#uc").value.trim(), anno = $("#ua").value, ruolo = $("#ur").value, stato = $("#us").value, anom = $("#uk").value;
    var args = { p_cerca: cerca || null, p_anno: anno ? Number(anno) : null, p_sezione: null };
    var x = await chiamaUtenti(args);
    if (x.error) { el.innerHTML = '<div class="avviso bad">Impossibile leggere gli utenti: ' + esc(x.error.message) + ". Riprova con <b>Aggiorna</b>.</div>"; return; }
    var v2 = x.v2;
    // filtri che richiedono la v2: disabilitati e azzerati quando la lista arriva dalla v1
    ["ne", "mai", "ses"].forEach(function (v) { var o = $("#uk").querySelector('option[value="' + v + '"]'); if (o) o.disabled = !v2; });
    if (!v2 && ["ne", "mai", "ses"].indexOf(anom) >= 0) { $("#uk").value = ""; anom = ""; }
    var sette = Date.now() - 7 * 864e5;
    var rows = (x.data || []).filter(function (u) {
      if (ruolo && u.ruolo !== ruolo) return false;
      if (stato && (stato === "s") !== !!u.sospeso) return false;
      if (anom === "pc") return !u.anno;
      if (anom === "ps") return !u.sezione;
      if (anom === "n7") return new Date(u.creato).getTime() >= sette;
      if (anom === "ne") return u.email_confermata === false;
      if (anom === "mai") return !u.ultimo_accesso;
      if (anom === "ses") return u.sessioni_attive > 0;
      return true;
    });
    var avv = x.avviso ? '<div class="avviso info">' + x.avviso + "</div>" : "";
    el.innerHTML = avv + tabella(["Nome", "Email", "Classe", "Ruolo", "Stato", "Email confermata", "Ultimo accesso", "Sessioni", "Iscritto", "Azioni"], rows.map(function (u) {
      var classe = (u.anno ? esc(u.anno + "ª") : st("senza classe", "warn")) + " " + (u.sezione ? esc(u.sezione) : st("senza sezione", "warn"));
      return [esc(u.cognome + " " + u.nome), esc(u.email), classe, st(u.ruolo, u.ruolo === "admin" ? "info" : "off"), u.sospeso ? st("sospeso", "bad") : st("attivo", "ok"),
        v2 ? (u.email_confermata ? st("sì", "ok") : st("no", "warn")) : "n.d.", v2 ? esc(u.ultimo_accesso ? ora(u.ultimo_accesso) : "mai") : "n.d.", v2 ? num(u.sessioni_attive) : "n.d.", esc(ora(u.creato)),
        '<button class="cav-btn cav-btn--ghost cav-btn--small" data-mod="' + esc(u.id) + '" type="button">Modifica…</button>'];
    })) + '<p style="color:var(--cav-faint);font-size:.8rem">' + rows.length + " utenti mostrati su " + (x.data || []).length + ".</p>";
    el.querySelectorAll("[data-mod]").forEach(function (b) { b.onclick = function () { modificaUtente(rows.find(function (u) { return u.id === b.dataset.mod; })); }; });
  }
  document.addEventListener("input", function (e) { if (e.target && /^u[carsk]$/.test(e.target.id || "") && $("#ulist")) { clearTimeout(listaUtenti.t); listaUtenti.t = setTimeout(listaUtenti, 250); } });
  document.addEventListener("change", function (e) { if (e.target && /^u[arsk]$/.test(e.target.id || "") && $("#ulist")) listaUtenti(); });

  function modale(html) { $("#modale").innerHTML = '<div class="mod-ov" role="dialog" aria-modal="true"><div class="mod">' + html + "</div></div>"; $("#modale").querySelectorAll("[data-chiudi]").forEach(function (b) { b.onclick = function () { $("#modale").innerHTML = ""; }; }); }
  function modificaUtente(u) {
    if (!u) return;
    modale('<h3>Modifica ' + esc(u.cognome + " " + u.nome) + '</h3><p style="color:var(--cav-muted);line-height:1.5">Operazione <b>di modifica</b> sui dati di produzione. Cosa succede: <br>• <b>Sospendere</b> revoca subito tutte le sue sessioni: viene espulso da ogni app.<br>• <b>Ruolo admin</b> dà accesso a questo pannello e ai pannelli admin delle app.<br>Non puoi sospendere o declassare te stesso.</p><label>Ruolo<br><select id="mr" style="width:100%;padding:8px;border-radius:10px"><option>studente</option><option>docente</option><option>admin</option></select></label><label style="display:block;margin-top:10px"><input type="checkbox" id="ms"> Sospeso</label><label style="display:block;margin-top:10px"><input type="checkbox" id="mc"> Ho capito le conseguenze e voglio applicare la modifica</label><p id="mm" class="messaggio"></p><div class="az"><button class="cav-btn cav-btn--ghost" data-chiudi type="button">Annulla</button><button class="cav-btn cav-btn--ghost" id="mrev" type="button" title="Chiude tutte le sessioni e i codici di accesso, senza sospendere">Revoca sessioni</button><button class="cav-btn cav-btn--pink" id="mok" type="button">Applica</button></div>');
    $("#mr").value = u.ruolo; $("#ms").checked = !!u.sospeso;
    $("#mrev").onclick = async function () {
      if (!$("#mc").checked) { $("#mm").textContent = "Spunta la conferma per procedere."; return; }
      if (u.id === myId) { $("#mm").textContent = "Non puoi revocare le tue sessioni da qui: usa «Esci»."; return; }
      var x = await sb.rpc("sessioni_revoca_admin", { p_user: u.id });
      if (x.error) { $("#mm").textContent = x.error.message; return; }
      $("#modale").innerHTML = ""; caricato.pan = 0; listaUtenti();
    };
    $("#mok").onclick = async function () {
      if (!$("#mc").checked) { $("#mm").textContent = "Spunta la conferma per procedere."; return; }
      var r = await sb.rpc("admin_center_imposta_stato", { p_user: u.id, p_ruolo: $("#mr").value, p_sospeso: $("#ms").checked });
      if (r.error) { $("#mm").textContent = r.error.message; return; }
      $("#modale").innerHTML = ""; caricato.pan = 0; listaUtenti();
    };
  }

  VISTE.ai = async function () {
    await carica("ai", "admin_center_ai", true); await carica("pan", "admin_center_panoramica");
    var h = guida("ai"), A = data.ai.dati;
    if (mancaMigrazione) h += avvisoMig();
    if (data.ai.errore) h += '<div class="avviso bad">' + esc(data.ai.errore) + "</div>";
    if (A) {
      var tot = A.provider.filter(function (x) { return x.nome !== "CLOUDFLARE_ACCOUNT_ID"; }), pronti = tot.filter(function (x) { return x.attivo && x.chiavi_attive > 0; });
      var uso7 = A.per_app_7g.reduce(function (s, x) { return s + x.richieste; }, 0), err7 = A.per_app_7g.reduce(function (s, x) { return s + x.errori; }, 0);
      h += '<div class="kpi">' + kpi("Stato AI", pronti.length ? "Configurata" : "Non pronta", pronti.length + " provider con chiavi attive", pronti.length ? "ok" : "bad") + kpi("Richieste 7 giorni", num(uso7), err7 + " errori", err7 ? "warn" : "") + kpi("Utenti al limite orario", num(A.utenti_al_limite_ora), "quota " + A.quota_oraria + " richieste/ora per utente") + kpi("Prova reale", uso7 ? "Eseguita" : "Non ancora", uso7 ? "ci sono richieste registrate" : "nessuna richiesta registrata: serve una prova con account @lcavour.it", uso7 ? "ok" : "warn") + "</div>";
      var righe = PROVIDERS.map(function (c) {
        var d = A.provider.find(function (x) { return x.nome === c.id; }), stato, cl;
        if (!d) { stato = "Non registrato"; cl = "off"; } else if (!d.attivo) { stato = "Disattivato"; cl = "off"; } else if (d.chiavi_attive > 0 && d.chiavi_in_errore > 0) { stato = "Con errori"; cl = "warn"; } else if (d.chiavi_attive > 0) { stato = "Pronto"; cl = "ok"; } else if (d.chiavi_totali > 0) { stato = "Chiavi disattivate"; cl = "off"; } else { stato = "Senza chiavi"; cl = "bad"; }
        if (!d && c.id !== "LLM7" && c.id !== "OVH") { stato = "Non registrato"; cl = "off"; }
        var mod = c.m.map(function (m) { return esc(m[0]) + " " + (m[1] === 1 ? "✅" : m[1] === 0 ? "❌" : "·"); }).join("<br>");
        return [esc(c.n), st(stato, cl), d ? d.chiavi_attive + "/" + d.chiavi_totali : "—", d ? num(d.richieste_7g) + (d.errori_7g ? " (" + d.errori_7g + " err.)" : "") : "—", '<details class="dett"><summary>' + c.m.length + ' modelli</summary><div class="in">' + mod + (c.nota ? "<br><i>" + esc(c.nota) + "</i>" : "") + "</div></details>"];
      });
      h += box("Provider e modelli", tabella(["Provider", "Stato", "Chiavi attive/totali", "Richieste 7 g", "Modelli"], righe), "✅ provato dal vivo il 06/12/2026 · ❌ non funzionante · · non verificato");
      h += box("Chiavi (solo stato, mai i valori)", tabella(["Provider", "Etichetta", "Stato", "Errori di fila", "Ultimo uso", "Nel Vault"], A.chiavi.filter(function (k) { return k.provider !== "CLOUDFLARE_ACCOUNT_ID"; }).map(function (k) { return [esc(k.provider), esc(k.etichetta || "—"), k.attiva ? st("attiva", k.errori_consecutivi >= 5 ? "warn" : "ok") : st("disattivata", "off"), k.errori_consecutivi, esc(ora(k.ultimo_uso)), k.segreto_nel_vault ? st("sì", "ok") : st("MANCA", "bad")]; })), "il valore resta nel Vault");
      h += box("Richieste per app (7 giorni)", barre(A.per_app_7g, "app", "richieste")) + box("Richieste per giorno (14 giorni)", barre(A.per_giorno_14g.map(function (x) { return { g: x.giorno, richieste: x.richieste }; }), "g", "richieste"));
    }
    h += box("Come funziona il fallback", '<div style="line-height:1.6;color:var(--cav-muted)"><ol style="margin:0;padding-left:20px"><li>La richiesta viene classificata <b>fast</b> (breve) o <b>deep</b> (lunga), salvo indicazione dell\'app.</li><li>Il router costruisce una coda di combinazioni provider × chiave × modello (prima il livello giusto, poi l\'altro) e le ruota in modo circolare.</li><li>Se una chiamata fallisce passa alla successiva (timeout 10 s per chiamata, 25 s totali).</li><li>Ogni errore mette quella combinazione in pausa: 429 giornaliero 6 h, 429 normale secondo il provider (60 s), chiave non valida o senza credito 24 h, modello inesistente 6 h, errore server 30 s.</li><li>Se tutto è in pausa per guasti temporanei riprova le 2 combinazioni che si liberano prima; altrimenti risponde 503 con i secondi di attesa.</li><li>Quota: 60 richieste/ora per utente (condivisa tra le app). Solo account @lcavour.it con email confermata.</li></ol></div>');
    h += box("Procedura sicura: aggiungere, ruotare o disattivare una chiave", '<div style="line-height:1.6;color:var(--cav-muted)">Il pannello non modifica le chiavi di proposito. Dal <b>SQL Editor</b> del Dashboard Supabase, con le dovute cautele:<pre>-- Disattivare una chiave (reversibile, consigliato al posto della cancellazione)\nupdate ai.chiavi set attiva = false where etichetta = \'groq-3\';\n\n-- Aggiungere una chiave (il valore va solo nel Vault)\nselect vault.create_secret(\'<VALORE>\', \'ai_nome-chiave\', \'Chiave AI PROVIDER\');\n-- poi collegare l\'id restituito:\ninsert into ai.chiavi (provider, vault_secret_id, etichetta) values (\'GROQ\', \'<id-del-segreto>\', \'groq-7\');</pre>Conseguenze: le istanze della funzione ricaricano le chiavi ogni 10 minuti. Non incollare mai chiavi in chat, file o screenshot; se una chiave è stata esposta, rigenerala sul sito del provider.</div>');
    return h;
  };

  VISTE.attivita = async function () {
    await carica("att", "admin_center_attivita", true);
    var h = guida("attivita"), a = data.att.dati;
    if (mancaMigrazione) return h + avvisoMig();
    if (data.att.errore) return h + '<div class="avviso bad">' + esc(data.att.errore) + "</div>";
    h += '<div class="kpi">' + kpi("Arena · risultati", num(a.arena.risultati), a.arena.utenti + " utenti · ultimi 30 g: " + a.arena.ultimi_30g) + kpi("Arena · punteggio medio", a.arena.punteggio_medio_pct == null ? "—" : a.arena.punteggio_medio_pct + "%", "sulle domande corrette") + kpi("Audio · trascrizioni", num(a.audio.trascrizioni), a.audio.utenti + " utenti · ultimi 30 g: " + a.audio.ultimi_30g) + kpi("Classics · profili di studio", num(a.classics.profili_studio), a.classics.gruppi_attivi + " gruppi · " + a.classics.chat_aperte + " chat aperte") + kpi("Classics · tutor", num(a.classics.tutor_approvati), a.classics.tutor_in_attesa + " in attesa di approvazione", a.classics.tutor_in_attesa ? "warn" : "") + kpi("Materials · materiali", num(a.materials.materiali), bytes(a.materials.dimensione_totale_byte)) + "</div>";
    h += box("Richieste AI per app (30 giorni)", barre(a.ai_per_app_30g, "app", "richieste"));
    h += box("Valutazioni degli utenti per app", a.valutazioni.length ? tabella(["App", "Media stelle", "Voti"], a.valutazioni.map(function (v) { return [esc(v.app), esc(v.media), v.n]; })) : '<p class="vuoto">Nessuna valutazione ricevuta.</p>');
    h += '<div class="avviso info">🔒 Privacy: questa pagina mostra solo conteggi aggregati. Non elenca i risultati o le trascrizioni dei singoli studenti.</div>';
    return h;
  };

  VISTE.materiali = async function () {
    await carica("att", "admin_center_attivita");
    var h = guida("materiali"), a = data.att.dati;
    if (mancaMigrazione) return h + avvisoMig();
    if (!a) return h + '<div class="avviso bad">' + esc(data.att.errore || "Dati non disponibili") + "</div>";
    var m = a.materials;
    h += '<div class="kpi">' + kpi("Materiali", num(m.materiali), m.nascosti + " nascosti") + kpi("Spazio usato", bytes(m.dimensione_totale_byte), "somma delle dimensioni dichiarate") + kpi("Download", num(m.download_totali), "") + kpi("Segnalazioni aperte", num(m.segnalazioni_aperte), "da moderare in CAV Materials", m.segnalazioni_aperte ? "warn" : "ok") + "</div>";
    h += box("Materiali per materia", m.per_materia.length ? barre(m.per_materia.map(function (x) { return { k: x.materia || "(senza materia)", n: x.n }; }), "k", "n") : '<p class="vuoto">Non ci sono ancora materiali caricati.</p>');
    h += box("Dove si gestisce", '<p style="margin:0;color:var(--cav-muted);line-height:1.6">Moderazione, nascondere e mettere in evidenza i materiali: <a href="https://cav-materials.netlify.app" target="_blank" rel="noopener">CAV Materials</a> → area amministrazione. I file sono nel bucket privato Supabase Storage; quota dichiarata: 100 file al giorno e 150 MB per utente (da riverificare sull\'implementazione remota).</p>');
    return h;
  };

  VISTE.app = async function () {
    await carica("att", "admin_center_attivita"); var a = data.att.dati;
    var h = guida("app");
    h += box("Le quattro applicazioni", '<div class="kpi">' + APPS.map(function (x) { var n = a ? (x.id === "arena" ? a.arena.risultati + " risultati" : x.id === "audio" ? a.audio.trascrizioni + " trascrizioni" : x.id === "classics" ? a.classics.profili_studio + " profili" : a.materials.materiali + " materiali") : "n.d."; return '<div class="k"><small>' + esc(x.id) + "</small><b style=\"font-size:1.2rem\">" + esc(x.nome) + "</b><span>" + esc(x.d) + "<br>Tabelle: " + esc(x.t) + "<br>Dati: " + esc(n) + '<br><a href="' + x.url + '" target="_blank" rel="noopener">Apri sito ↗</a></span></div>'; }).join("") + "</div>");
    h += box("Edge Functions", tabella(["Funzione", "Versione", "JWT", "Usata da", "Cosa fa", "Dati toccati"], EDGE.map(function (e) { return ["<b>" + esc(e.nome) + "</b>", esc(e.v), e.jwt ? st("richiesto", "ok") : st("no (voluto)", "info"), esc(e.app), esc(e.f), esc(e.usa)]; })), "elenco verificato su Supabase il 06/12/2026");
    h += '<div class="avviso info">Le Edge Functions non sono leggibili dal database: se ne pubblichi una nuova, aggiorna questo elenco in <code>hub/admin.js</code>.</div>';
    return h;
  };

  VISTE.sicurezza = async function () {
    await carica("sic", "admin_center_sicurezza", true);
    var h = guida("sicurezza");
    if (mancaMigrazione) return h + avvisoMig();
    if (data.sic.errore) return h + '<div class="avviso bad">' + esc(data.sic.errore) + "</div>";
    var c = controlliSicurezza(data.sic.dati), n = function (l) { return c.filter(function (x) { return x.l === l; }).length; };
    h += '<div class="kpi">' + kpi("Da correggere", n("bad"), "", n("bad") ? "bad" : "ok") + kpi("Da verificare", n("warn"), "", n("warn") ? "warn" : "ok") + kpi("Informazioni", n("info"), "") + kpi("Controlli superati", n("ok"), "", "ok") + "</div>";
    h += box("Controlli", '<ul class="attn">' + c.map(function (x) { return '<li class="' + x.l + '"><span>' + (x.l === "bad" ? "🔴" : x.l === "warn" ? "🟡" : x.l === "ok" ? "🟢" : "🔵") + "</span><div><b>" + esc(x.t) + "</b><p>" + esc(x.d) + "</p>" + (x.p ? '<details class="dett"><summary>Cosa fare</summary><div class="in">' + esc(x.p) + "<br><i>Procedura da eseguire solo con autorizzazione, dopo aver letto le conseguenze.</i></div></details>" : "") + "</div><span></span></li>"; }).join("") + "</ul>");
    var AL = await sb.rpc("admin_center_admin_lista");
    if (AL.data) {
      h += box("Amministratori autorizzati", (AL.data.ruoli_admin_fuori_lista ? '<div class="avviso bad">⚠️ ' + AL.data.ruoli_admin_fuori_lista + " account hanno ruolo admin ma non sono in elenco: nessun accesso, da correggere.</div>" : "") + tabella(["Email", "Registrato", "Ruolo admin", "Sbloccato ora", "Ultimo accesso", "Stato"], AL.data.admin.map(function (x) { return [esc(x.email), x.registrato ? st("sì", "ok") : st("non ancora", "warn"), x.ruolo_admin ? st("sì", "ok") : st("al primo sblocco", "off"), x.sbloccato_ora ? st("sì", "ok") : "no", esc(x.ultimo_accesso ? ora(x.ultimo_accesso) : "mai"), x.bloccato_fino ? st("bloccato", "bad") : x.attivo ? st("attivo", "ok") : st("disattivato", "off")]; })), "solo questi due account possono essere admin");
    }
    var t = data.sic.dati.tabelle;
    h += box("Tabelle: RLS e privilegi", tabella(["Tabella", "RLS", "Policy", "Utenti: lettura", "Utenti: scrittura", "Anonimi", "Note"], t.map(function (x) { var k = x.schema + "." + x.nome, nota = x.policy === 0 && x.rls ? (ATTESE_SENZA_POLICY[k] ? "solo server (voluto)" : "solo tramite funzioni") : ""; return [esc(k), x.rls ? st("attivo", "ok") : st("DISATTIVO", "bad"), x.policy, x.auth_select ? "sì" : "no", x.auth_scrittura ? "sì" : "no", x.anon_select ? st("sì", "bad") : "no", esc(nota)]; })), "13 tabelle senza policy sono attese se non accessibili agli utenti");
    return h;
  };

  function descrivi(o, sic) {
    var k = o.schema + "." + o.nome, d = DESC[k], app, desc, imp;
    if (d) { app = d[0]; desc = d[1]; imp = d[2]; }
    else if (o.schema === "public") { var pre = Object.keys(PREF).find(function (p) { return o.nome.indexOf(p) === 0; }); app = pre ? PREF[pre] : "Suite"; desc = "Tabella di " + app + " (" + o.nome.replace(pre || "", "").replace(/_/g, " ") + ")."; imp = "media"; }
    else if (VIEW_SCHEMA[o.schema]) { app = { arena: "Arena", audio: "Audio", classics: "Classics", materials: "Materials" }[o.schema]; desc = "Alias di sola lettura di " + (o.dipende_da[0] || "una tabella") + ", con i permessi di chi legge. Non usato dal frontend."; imp = "bassa"; }
    else if (o.schema === "panoramica") { app = "Amministrazione"; desc = "Vista riassuntiva per consultazione amministrativa (SQL/Table Editor). Non esposta alle app."; imp = "bassa"; }
    else { app = "—"; desc = "Oggetto tecnico."; imp = "media"; }
    var g = sic && sic.tabelle.concat(sic.viste).find(function (x) { return x.schema === o.schema && x.nome === o.nome; });
    var acc = SOLO_SERVER[k] ? "Solo server (service role)" : g ? (g.anon_select ? "⚠️ anche anonimi · " : "") + (g.auth_select ? "Utenti: lettura" + (g.auth_scrittura ? " e scrittura (vincolate da RLS)" : "") : "Nessun accesso diretto agli utenti") : "n.d.";
    var uso = [], fe = o.schema === "public" && g && g.auth_select, ed = EDGE_TAB[k] || o.funzioni_che_la_citano > 0;
    if (fe) uso.push("frontend"); if (ed) uso.push(o.funzioni_che_la_citano > 0 ? "funzioni SQL (" + o.funzioni_che_la_citano + ")" : "Edge Functions"); if (EDGE_TAB[k] && o.funzioni_che_la_citano > 0) uso.push("Edge Functions");
    if (o.schema === "panoramica") uso.push("solo consultazione");
    return { k: k, app: app, desc: desc, imp: imp, acc: acc, uso: uso, usato: uso.length > 0, alias: VIEW_SCHEMA[o.schema] };
  }

  VISTE.database = async function (q) {
    await carica("db", "admin_center_database", true); await carica("sic", "admin_center_sicurezza");
    var h = guida("database");
    if (mancaMigrazione) return h + avvisoMig();
    if (data.db.errore) return h + '<div class="avviso bad">' + esc(data.db.errore) + "</div>";
    var D = data.db.dati, S = data.sic.dati; D.cat = D.oggetti.map(function (o) { return Object.assign({}, o, descrivi(o, S)); });
    var nt = D.cat.filter(function (o) { return o.tipo === "tabella"; }).length, nv = D.cat.length - nt, nu = D.cat.filter(function (o) { return !o.usato; }).length;
    h += '<div class="kpi">' + kpi("Tabelle", nt, "") + kpi("Viste", nv, "") + kpi("Funzioni", D.funzioni.length, "public, core, ai") + kpi("Relazioni (FK)", D.relazioni.length, "") + kpi("Oggetti non usati", nu, "verificati su codice e funzioni", nu ? "info" : "ok") + "</div>";
    h += '<div class="avviso info">Le viste negli schemi <b>arena, audio, classics, materials</b> non duplicano dati: sono alias di sola lettura delle tabelle <code>public</code>. Non vanno eliminate né spostate senza un piano: potrebbero servire a strumenti esterni.</div>';
    h += box("Catalogo oggetti", '<div class="filtri"><input id="dq" placeholder="Cerca per nome, app o funzione" value="' + esc(q || "") + '" aria-label="Cerca oggetti"><select id="ds"><option value="">Tutti gli schemi</option>' + Array.from(new Set(D.cat.map(function (o) { return o.schema; }))).map(function (s) { return "<option>" + esc(s) + "</option>"; }).join("") + '</select><select id="dt"><option value="">Tabelle e viste</option><option>tabella</option><option>vista</option></select><select id="du"><option value="">Usati e non usati</option><option value="u">Solo usati</option><option value="n">Solo non usati</option></select></div><div id="dlist"></div>');
    setTimeout(function () { var f = function () { disegnaCatalogo(D); }; ["dq", "ds", "dt", "du"].forEach(function (id) { $("#" + id).oninput = f; $("#" + id).onchange = f; }); f(); }, 0);
    h += box("Funzioni SQL", tabella(["Funzione", "Argomenti", "Privilegi elevati", "Chi la usa"], D.funzioni.map(function (f) { var u = RPC_FE.indexOf(f.nome) >= 0 ? "frontend" : RPC_EDGE.indexOf(f.nome) >= 0 ? "Edge Functions" : "interna / policy / trigger"; return [esc(f.schema + "." + f.nome), "<small>" + esc(f.argomenti || "—") + "</small>", f.secdef ? st("sì", "warn") : "no", esc(u)]; })), "uso verificato nel codice il 06/12/2026");
    h += box("Relazioni tra tabelle (chiavi esterne)", tabella(["Da", "Verso", "Vincolo"], D.relazioni.map(function (r) { return [esc(r.da), esc(r.a), "<small>" + esc(r.nome) + "</small>"]; })));
    return h;
  };
  function disegnaCatalogo(D) {
    var q = $("#dq").value.toLowerCase(), s = $("#ds").value, t = $("#dt").value, u = $("#du").value;
    var rows = D.cat.filter(function (o) { return (!q || (o.k + " " + o.app + " " + o.desc).toLowerCase().indexOf(q) >= 0) && (!s || o.schema === s) && (!t || o.tipo === t) && (!u || (u === "u") === o.usato); });
    var imp = { critica: "bad", alta: "warn", media: "info", bassa: "off" };
    $("#dlist").innerHTML = tabella(["Oggetto", "Tipo", "App", "Cosa contiene", "Accesso", "Uso", "Importanza"], rows.map(function (o) {
      var dett = '<details class="dett"><summary>dettagli</summary><div class="in">Righe stimate: ' + num(o.righe_stimate) + " · Dimensione: " + bytes(o.dimensione_byte) + " · RLS: " + (o.rls ? "attivo" : "n/a") + " · Policy: " + o.policy + (o.dipende_da.length ? "<br>Dipende da: " + esc(o.dipende_da.join(", ")) : "") + (o.alias ? "<br>Operazioni: sola lettura. Non modificare." : o.tipo === "tabella" ? "<br>Modifica diretta dal Table Editor sconsigliata: usa le app o le funzioni." : "") + "</div></details>";
      return ["<b>" + esc(o.k) + "</b>" + dett, esc(o.tipo), esc(o.app), esc(o.desc), "<small>" + esc(o.acc) + "</small>", o.usato ? esc(o.uso.join(", ")) : st("non usato", "info"), st(o.imp, imp[o.imp])];
    })) + '<p style="color:var(--cav-faint);font-size:.8rem">' + rows.length + " oggetti mostrati su " + D.cat.length + ".</p>";
  }

  VISTE.storage = async function () {
    var r = await sb.rpc("admin_center_storage"), h = guida("storage");
    if (r.error) {
      var nm = r.error.code === "PGRST202" || r.error.code === "42883" || /Could not find the function/i.test(String(r.error.message));
      return h + '<div class="avviso ' + (nm ? "warn" : "bad") + '">' + (nm ? "⚠️ La funzione <b>admin_center_storage</b> non è ancora presente su Supabase (migrazione <code>026</code> preparata ma non applicata). Finché non viene applicata questa area non può mostrare dati reali." : "Impossibile leggere i dati dello Storage: " + esc(r.error.message)) + "</div>";
    }
    var S = r.data; if (!S) return h + '<div class="avviso warn">Dati non disponibili (accesso non sbloccato).</div>';
    var liv = { ok: ["ok", "Spazio nella norma"], attenzione: ["warn", "Attenzione: oltre il 70%"], critico: ["bad", "Situazione critica: oltre l'85%"], urgente: ["bad", "Intervento urgente: oltre il 95%"] }[S.livello] || ["warn", "Livello non disponibile"];
    h += '<div class="avviso ' + (liv[0] === "ok" ? "info" : liv[0]) + '"><b>' + esc(liv[1]) + ".</b> " + (S.livello === "ok" ? "" : "Elimina materiali non più utili o chiedi agli utenti di caricare file più leggeri. Procedure in GUIDA-STORAGE.md.") + "</div>";
    h += '<div class="kpi">' + kpi("Spazio usato", bytes(S.usato), "su " + bytes(S.tetto) + " (" + S.percentuale + "%)", liv[0]) + kpi("Disponibile", bytes(S.tetto - S.usato), "prima della soglia") + kpi("File", num(S.file), "dimensione media " + bytes(S.media)) + kpi("Upload falliti", num(S.upload_falliti_7g), "ultimi 7 giorni", S.upload_falliti_7g ? "warn" : "ok") + kpi("File orfani", num(S.orfani.pronti_da_rimuovere), "pronti · " + num(S.orfani.in_attesa_7_giorni) + " in attesa dei 7 giorni", S.orfani.pronti_da_rimuovere ? "warn" : "ok") + "</div>";
    h += box("Spazio per utente", tabella(["Utente", "File", "Spazio", "Quota 15 MB"], S.per_utente.map(function (x) { return [esc(x.utente), num(x.file), bytes(x.byte), x.byte >= 15 * 1048576 ? st("esaurita", "bad") : x.byte >= 12 * 1048576 ? st("quasi piena", "warn") : st("ok", "ok")]; })), "primi 20");
    var tot = S.per_formato.reduce(function (a, x) { return a + Number(x.byte); }, 0) || 1;
    h += box("Distribuzione per formato", S.per_formato.map(function (x) { return '<div class="bar-h"><span>' + esc(x.formato) + '</span><i style="width:' + Math.max(2, Math.round(x.byte * 100 / tot)) + '%"></i><span>' + bytes(x.byte) + "</span></div>"; }).join("") || '<p class="vuoto">Nessun file.</p>');
    h += box("Ultimi upload", tabella(["Quando", "File", "Dimensione", "Utente"], S.ultimi_upload.map(function (x) { return [esc(ora(x.quando)), esc(x.file), bytes(x.byte), esc(x.utente || "—")]; })));
    h += box("Upload falliti recenti", tabella(["Quando", "Fase", "Motivo"], S.ultimi_falliti.map(function (x) { return [esc(ora(x.quando)), esc(x.fase), esc(x.motivo || "—")]; })), "solo fase e motivo, nessun contenuto");
    var P = S.pulizia;
    h += box("Pulizia automatica dei file orfani", '<p style="margin:0;line-height:1.6">Ultima esecuzione: <b>' + esc(P.ultima_esecuzione ? ora(P.ultima_esecuzione) : "mai eseguita") + "</b> · file rimossi in totale: <b>" + num(P.rimossi_totali) + "</b> · errori nell'ultima esecuzione: <b>" + num(P.errori_ultima) + "</b>.</p>" + (P.ultima_esecuzione ? "" : '<div class="avviso warn" style="margin-top:10px">La pulizia non è ancora attivata: la funzione <code>materiali-pulizia</code> va pubblicata e pianificata (procedura in GUIDA-STORAGE.md). Finché non gira, gli orfani restano nello Storage.</div>'));
    return h;
  };

  VISTE.log = async function () {
    await carica("log", "admin_center_log", true);
    var h = guida("log"), L = data.log.dati;
    if (mancaMigrazione) return h + avvisoMig();
    if (data.log.errore) return h + '<div class="avviso bad">' + esc(data.log.errore) + "</div>";
    h += '<div class="kpi">' + kpi("Errori AI recenti", L.ai_errori_recenti.length, "ultimi 50", L.ai_errori_recenti.length ? "warn" : "ok") + kpi("Sessioni revocate", L.sessioni_revocate_recenti.length, "ultime 50") + kpi("Codici di passaggio scaduti", L.passaggi_scaduti_non_usati_7g, "non usati, 7 giorni") + kpi("Eventi Auth", L.auth_recenti.length, "ultimi 50") + "</div>";
    h += box("Errori AI", tabella(["Quando", "App", "Provider", "Esito"], L.ai_errori_recenti.map(function (x) { return [esc(ora(x.quando)), esc(x.app), esc(x.provider || "tutti falliti"), st(x.esito, "bad")]; })));
    h += box("Sessioni revocate", tabella(["Quando", "App", "Motivo"], L.sessioni_revocate_recenti.map(function (x) { return [esc(ora(x.quando)), esc(x.app), esc(x.motivo || "—")]; })));
    h += box("Eventi di autenticazione", tabella(["Quando", "Azione"], L.auth_recenti.map(function (x) { return [esc(ora(x.quando)), esc(x.azione || "—")]; })));
    var RG = await sb.rpc("admin_center_registro");
    if (RG.data) h += box("Registro azioni amministrative", tabella(["Quando", "Chi", "Azione", "Esito", "Dettaglio"], RG.data.map(function (x) { return [esc(ora(x.quando)), esc(x.email || "—"), esc(x.azione), st(x.esito, x.esito === "ok" ? "ok" : "bad"), esc(x.dettaglio || "")]; })), "ultime 100: sblocchi, tentativi falliti, modifiche utenti");
    h += '<div class="avviso info">I log delle Edge Functions e di Auth non sono nel database: Dashboard Supabase → Edge Functions → <b>ai</b> → Logs, e Authentication → Logs.</div>';
    return h;
  };

  // ---------- Navigazione e ricerca ----------
  function costruisciNav() {
    var pr = problemi().filter(function (x) { return x.l === "bad" || x.l === "warn"; }), conta = {}; pr.forEach(function (x) { conta[x.a] = (conta[x.a] || 0) + 1; });
    $("#nav").innerHTML = AREE.map(function (a) { return '<a href="#' + a.id + '" data-a="' + a.id + '"><span>' + a.icona + "</span>" + esc(a.nome) + (conta[a.id] ? '<span class="n">' + conta[a.id] + "</span>" : "") + "</a>"; }).join("");
    segna();
  }
  function areaCorrente() { var id = (location.hash || "#dashboard").slice(1).split("?")[0]; return AREE.find(function (a) { return a.id === id; }) || AREE[0]; }
  function segna() { var c = areaCorrente().id; document.querySelectorAll("#nav a").forEach(function (a) { if (a.dataset.a === c) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }); }
  async function mostra(forza) {
    var a = areaCorrente(), q = new URLSearchParams((location.hash.split("?")[1] || "")).get("q");
    $("#titolo").textContent = a.icona + " " + a.nome; segna(); $("#side").classList.remove("on");
    $("#contenuto").innerHTML = '<div class="cav-skeleton" style="height:120px;border-radius:16px"></div>';
    try { $("#contenuto").innerHTML = await VISTE[a.id](q); } catch (e) { $("#contenuto").innerHTML = '<div class="avviso bad">Errore imprevisto: ' + esc(e.message) + "</div>"; }
    $("#agg").textContent = "Dati letti da Supabase alle " + new Date().toLocaleTimeString("it-IT") + ". Premi Aggiorna per rileggerli.";
    costruisciNav();
  }
  function indicizza() {
    ricercaIndice = AREE.map(function (a) { return { t: a.nome, s: "Area", h: "#" + a.id, k: a.nome + " " + a.kw }; });
    PROVIDERS.forEach(function (p) { ricercaIndice.push({ t: p.n, s: "Provider AI", h: "#ai", k: p.n + " " + p.id + " " + p.m.map(function (m) { return m[0]; }).join(" ") }); });
    EDGE.forEach(function (e) { ricercaIndice.push({ t: "Edge Function " + e.nome, s: "Applicazioni", h: "#app", k: e.nome + " " + e.f }); });
    if (data.db && data.db.dati && data.db.dati.cat) data.db.dati.cat.forEach(function (o) { ricercaIndice.push({ t: o.k, s: "Database · " + o.tipo, h: "#database?q=" + encodeURIComponent(o.nome), k: o.k + " " + o.app + " " + o.desc }); });
    if (data.sic && data.sic.dati) controlliSicurezza(data.sic.dati).forEach(function (c) { ricercaIndice.push({ t: c.t, s: "Sicurezza", h: "#sicurezza", k: c.t + " " + c.d }); });
  }
  function cerca() {
    var q = $("#cerca").value.trim().toLowerCase(), ris = $("#ris"); if (!q) { ris.hidden = true; return; }
    indicizza();
    var m = ricercaIndice.filter(function (x) { return x.k.toLowerCase().indexOf(q) >= 0; }).slice(0, 14);
    ris.innerHTML = m.length ? m.map(function (x) { return '<button type="button" data-h="' + esc(x.h) + '">' + esc(x.t) + " <small>· " + esc(x.s) + "</small></button>"; }).join("") : '<p class="vuoto">Nessun risultato. Gli oggetti del database compaiono dopo aver aperto il Database tecnico.</p>';
    ris.hidden = false; ris.querySelectorAll("button").forEach(function (b) { b.onclick = function () { ris.hidden = true; $("#cerca").value = ""; location.hash = b.dataset.h; }; });
  }

  async function avvia() {
    var g = await sb.auth.getSession(), gate = $("#gateMsg");
    if (!g.data.session) { gate.innerHTML = "Per entrare devi accedere a CAV Hub con un account amministratore, poi tornare qui."; return; }
    myId = g.data.session.user.id;
    var s = await sb.rpc("admin_center_stato");
    if (s.error) { gate.textContent = "Impossibile verificare l'accesso: " + s.error.message + " (migrazione 024 non applicata?)"; return; }
    var S = s.data || {};
    if (!S.autorizzato) { gate.textContent = "Quest'area è riservata ai due amministratori autorizzati. Il tuo account non è nell'elenco o la sua email non è confermata."; return; }
    if (!S.sbloccato) {
      var fine = S.bloccato_fino ? "Troppi tentativi errati: riprova dopo le " + new Date(S.bloccato_fino).toLocaleTimeString("it-IT") + "." : "";
      gate.innerHTML = 'Account riconosciuto. Inserisci il <b>token personale</b> per entrare (vale 2 ore).<br><br><input id="tk" type="password" autocomplete="off" placeholder="Token personale" style="width:100%;box-sizing:border-box;padding:10px;border-radius:12px;border:1px solid var(--cav-line);background:rgba(255,255,255,.06);color:#fff"><p id="tkm" class="messaggio">' + esc(fine) + '</p><button class="cav-btn" id="tkb" type="button">Entra</button>';
      var prova = async function () {
        var v = $("#tk").value.trim(); if (!v) return; $("#tkb").disabled = true;
        var x = await sb.rpc("admin_center_sblocca", { p_token: v }); $("#tk").value = ""; $("#tkb").disabled = false;
        if (x.error) { $("#tkm").textContent = "Errore: " + x.error.message; return; }
        var d = x.data || {};
        if (d.ok) { location.reload(); return; }
        $("#tkm").textContent = d.motivo === "bloccato" ? "Troppi tentativi errati: accesso bloccato per 15 minuti." : d.motivo === "token_errato" ? "Token errato. Tentativi rimasti: " + d.tentativi_rimasti + "." : "Accesso negato (" + (d.motivo || "errore") + ").";
      };
      $("#tkb").onclick = prova; $("#tk").onkeydown = function (e) { if (e.key === "Enter") prova(); };
      return;
    }
    $("#gate").hidden = true; $("#app").hidden = false;
    $("#esci").onclick = async function () { await sb.rpc("admin_center_blocca"); location.reload(); };
    $("#scade").textContent = "Accesso valido fino alle " + new Date(S.scade_il).toLocaleTimeString("it-IT") + ".";
    $("#cerca").oninput = cerca; document.addEventListener("click", function (e) { if (!e.target.closest(".cerca")) $("#ris").hidden = true; });
    $("#ricarica").onclick = function () { caricato = {}; mancaMigrazione = false; mostra(true); };
    $("#menuM").onclick = function () { $("#side").classList.toggle("on"); };
    window.addEventListener("hashchange", function () { mostra(); });
    costruisciNav(); await mostra();
  }
  avvia();
})();
