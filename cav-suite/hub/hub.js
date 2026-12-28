// CAV – sito principale: anteprima, accesso, registrazione, classe e sezione, apertura delle app.
(function () {
  "use strict";

  var CFG = {
    SUPABASE_URL: "https://leiulwaaexzixkiemamq.supabase.co",
    SUPABASE_KEY: "sb_publishable_ST9eYkxiX5l8q9v3SOlp4w_4Xqek_aL",
    HUB: "https://cav-hub.netlify.app",
    // Iscrizioni agli studenti con mail @lcavour.it. Il dominio e' imposto anche dal database (trigger cav_solo_dominio):
    // questa costante decide solo se l'Hub mostra il modulo. Per richiuderle: false + disattivare "Allow new users to sign up" in Supabase.
    REGISTRAZIONE_APERTA: true,
    APPS: {
      arena: { nome: "Cav Arena", icona: "🏛️", colore: "#ffd23f", url: "https://cav-arena-ucl4.netlify.app",
        motto: "Allenati con le verifiche di latino e greco.", punti: ["Questionari su grammatica e lessico", "Statistiche dei tuoi progressi", "Modalità a tempo"] },
      audio: { nome: "Cav Audio", icona: "🎙️", colore: "#ff3d8b", url: "https://cav-audio.netlify.app",
        motto: "Dalla lezione al testo, in pochi minuti.", punti: ["Trascrizione di registrazioni e file audio", "Testo diviso in frasi con il tempo", "Assistente per riassunti e domande"] },
      classics: { nome: "Cav Classics", icona: "📚", colore: "#2ef2c0", url: "https://cav-classics.netlify.app",
        motto: "Studio approfondito di greco e latino.", punti: ["Percorsi di grammatica e testi", "Ripetizioni con studenti tutor", "Gruppi di studio con la tua classe"] },
      materials: { nome: "Cav Materials", icona: "🗂️", colore: "#a98bff", url: "https://cav-materials.netlify.app",
        motto: "Appunti e materiali condivisi tra compagni.", punti: ["Materiali per classe o per tutto l'istituto", "Ricerca per materia e tipo di file", "Riassunti e quiz dall'assistente"] }
    }
  };

  // Cosa dice il link di una mail (invito o link scaduto): va letto prima che la libreria ripulisca l'indirizzo
  var arrivo = new URLSearchParams(location.hash.slice(1));
  var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
  });

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var params = new URLSearchParams(location.search);
  var appRichiesta = params.get("app") && CFG.APPS[params.get("app")] ? params.get("app") : null;
  var utente = null, profilo = null;
  // Impronta creata dall'app che chiede l'ingresso: il codice varra' solo nel browser che l'ha creata
  var sfidaRichiesta = appRichiesta && /^[0-9a-f]{64}$/.test(params.get("sfida") || "") ? { app: appRichiesta, v: params.get("sfida") } : null;

  // L'impronta resta solo in memoria: tornando indietro l'ingresso non riparte da solo
  if (sfidaRichiesta) history.replaceState(null, "", location.pathname + location.hash);

  // ---------- Viste ----------
  function vista(nome) {
    $$(".vista").forEach(function (v) { v.classList.toggle("on", v.id === "v-" + nome); });
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (nome !== "accesso") { $("#ok-mail").classList.add("nascosto"); }
  }
  function tabAccesso(quale) {
    if (!CFG.REGISTRAZIONE_APERTA) quale = "login";
    var login = quale === "login";
    $$(".tabs button").forEach(function (b) { b.setAttribute("aria-selected", String((b.dataset.tab === "login") === login)); });
    $("#formLogin").classList.toggle("nascosto", !login);
    $("#formReg").classList.toggle("nascosto", login);
    $("#ok-mail").classList.add("nascosto");
    $("#mLogin").textContent = ""; $("#mReg").textContent = "";
    $("#rinviaLogin").classList.add("nascosto");
  }
  function barraUtente(on) {
    $("#azioniTop").classList.toggle("nascosto", on);
    $("#azioniUtente").classList.toggle("nascosto", !on);
    if (!on) $("#saluto").textContent = ""; // nessun nome residuo dopo logout o cambio account
  }
  // Saluto con il nome del profilo autenticato; fallback neutro se il nome manca.
  function aggiornaSaluto() {
    var nome = profilo && profilo.nome ? String(profilo.nome).trim() : "";
    $("#saluto").textContent = nome ? salutoOra() + ", " + nome : "Bentornato";
  }
  function messaggio(id, testo, ok) {
    var p = $(id); p.textContent = testo || ""; p.className = "messaggio " + (ok ? "ok" : "err");
  }
  function caricamento(btn, on) { btn.disabled = on; btn.classList.toggle("carica", on); btn.setAttribute("aria-busy", String(on)); }
  function scuoti(el) { el.classList.remove("scuoti"); void el.offsetWidth; el.classList.add("scuoti"); }
  function forza(p) {
    var punti = 0;
    if (p.length >= 12) punti++; if (p.length >= 16) punti++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) punti++; if (/\d/.test(p)) punti++; if (/[^\w\s]/.test(p)) punti++;
    return p ? Math.max(1, punti) : 0;
  }
  function disegnaForza(sel, p) {
    var f = forza(p), colori = ["", "#ff7ab0", "#ff9f43", "#ffd23f", "#9be36b", "#2ef2c0"];
    var bar = $(sel); if (!bar) return;
    bar.style.width = (f * 20) + "%"; bar.style.background = colori[f] || "transparent";
  }
  $$("[data-caps]").forEach(function (avv) {
    var campo = document.getElementById(avv.dataset.caps);
    ["keydown", "keyup"].forEach(function (ev) { campo.addEventListener(ev, function (e) { if (e.getModifierState) avv.classList.toggle("nascosto", !e.getModifierState("CapsLock")); }); });
    campo.addEventListener("blur", function () { avv.classList.add("nascosto"); });
  });

  $$("[data-vai]").forEach(function (b) {
    b.addEventListener("click", function (e) {
      e.preventDefault();
      var v = b.dataset.vai;
      if (v === "anteprima") { vista("anteprima"); return; }
      if (utente && v !== "anteprima" && profilo) { vista("app"); return; }
      vista("accesso");
      tabAccesso(v === "registrazione" ? "reg" : "login");
    });
  });
  $$(".tabs button").forEach(function (b) { b.addEventListener("click", function () { tabAccesso(b.dataset.tab); }); });
  $$("[data-cambia]").forEach(function (b) { b.addEventListener("click", function () { tabAccesso(b.dataset.cambia); window.scrollTo({ top: 0 }); }); });
  if (!CFG.REGISTRAZIONE_APERTA) {
    $$("[data-tab=reg],[data-vai=registrazione],[data-cambia]").forEach(function (b) { b.hidden = true; });
    $$(".tabs").forEach(function (t) { t.hidden = true; });
    var sub = $("#formLogin .sub");
    if (sub) sub.textContent = "Usa la mail istituzionale della scuola. Le nuove iscrizioni non sono ancora aperte: stiamo completando le verifiche su privacy e autorizzazione.";
  }

  // ---------- Mostra/nascondi password ----------
  $$(".occhio").forEach(function (b) {
    b.addEventListener("click", function () {
      var campo = document.getElementById(b.dataset.occhio);
      var mostra = campo.type === "password";
      campo.type = mostra ? "text" : "password";
      b.textContent = mostra ? "🙈" : "👁";
      b.setAttribute("aria-pressed", String(mostra));
      campo.focus();
    });
  });

  // ---------- Controlli in tempo reale in registrazione ----------
  function controllaRegistrazione() {
    var mail = $("#rMail").value.trim().toLowerCase(), p1 = $("#rPass").value, p2 = $("#rPass2").value;
    var aMail = $("#aMail"), aPass = $("#aPass"), aPass2 = $("#aPass2");
    var okMail = /@lcavour\.it$/.test(mail);
    aMail.textContent = mail === "" ? "" : okMail ? "Mail istituzionale riconosciuta." : "Usa la mail che termina con @lcavour.it";
    aMail.className = "aiuto " + (mail === "" ? "" : okMail ? "ok" : "no");
    var okPass = p1.length >= 12;
    disegnaForza("#forzaBar", p1);
    aPass.textContent = p1 === "" ? "" : okPass ? "Lunghezza corretta." : "Ancora " + (12 - p1.length) + " caratteri.";
    aPass.className = "aiuto " + (p1 === "" ? "" : okPass ? "ok" : "no");
    var uguali = p2 !== "" && p1 === p2;
    aPass2.textContent = p2 === "" ? "" : uguali ? "Le password coincidono." : "Le password non coincidono.";
    aPass2.className = "aiuto " + (p2 === "" ? "" : uguali ? "ok" : "no");
    return okMail && okPass && uguali;
  }
  ["#rMail", "#rPass", "#rPass2"].forEach(function (s) { $(s).addEventListener("input", controllaRegistrazione); });

  // ---------- Errori di Auth ----------
  var mailDaConfermare = null;
  function troppe(e) { return !!e && (e.status === 429 || /rate limit|too many/i.test(e.message || "")); }
  function erroreMail(e) {
    var c = (e && e.code) || "", m = (e && e.message) || "";
    if (c === "over_email_send_rate_limit" || /email rate limit|only request this after/i.test(m)) return "In questo momento non possiamo inviare altre mail. Riprova più tardi.";
    if (c === "email_address_not_authorized" || /not authorized|sending .*(mail|email)/i.test(m)) return "Non riusciamo a inviare la mail di conferma. Avvisa il gestore del progetto.";
    if (troppe(e)) return "Troppe richieste dalla stessa rete. Aspetta qualche minuto e riprova.";
    return "";
  }
  async function rinvia(esito) {
    if (!mailDaConfermare) return;
    var r = await sb.auth.resend({ type: "signup", email: mailDaConfermare, options: { emailRedirectTo: CFG.HUB + "/" } });
    messaggio(esito, r.error ? erroreMail(r.error) || "Invio non riuscito. Riprova più tardi." : "Se l'account è da confermare, ti abbiamo inviato un nuovo link.", !r.error);
  }
  $("#rinvia").addEventListener("click", function () { rinvia("#mConferma"); });
  $("#rinviaLogin").addEventListener("click", function () { rinvia("#mLogin"); });

  // ---------- Accesso ----------
  $("#formLogin").addEventListener("submit", async function (e) {
    e.preventDefault();
    var btn = $("#bLogin"), mailL = $("#lMail").value.trim().toLowerCase();
    if (!mailL || !$("#lPass").value) { messaggio("#mLogin", "Scrivi mail e password.", false); scuoti($("#formLogin")); return; }
    caricamento(btn, true); messaggio("#mLogin", "", true);
    var r;
    // Accesso e rinnovo condividono il limite di Auth per indirizzo: a scuola puo' capitare. Si aspetta e si riprova.
    var attese = [8, 15, 30, 45, 60, 60];
    for (var i = 0; ; i++) {
      try { r = await sb.auth.signInWithPassword({ email: mailL, password: $("#lPass").value }); }
      catch (err) { r = { error: { message: "rete" } }; }
      if (!troppe(r.error) || i >= attese.length) break;
      var secondi = Math.ceil(attese[i] * (0.5 + Math.random()));
      messaggio("#mLogin", "Molti stanno entrando insieme: riprovo da solo tra circa " + secondi + " secondi. Lascia aperta la pagina.", true);
      await attendi(secondi * 1000);
    }
    caricamento(btn, false);
    if (r.error) {
      var m = troppe(r.error) ? "Troppi accessi dalla stessa rete. Aspetta qualche minuto e riprova."
        : /confirm/i.test(r.error.message) ? "Devi prima confermare la mail: apri il link che ti abbiamo inviato (controlla anche lo spam)."
        : /rete|fetch|network/i.test(r.error.message) ? "Connessione assente o lenta. Controlla la rete e riprova."
        : r.error.status >= 500 ? "Il servizio di accesso non risponde. Riprova tra poco."
        : "Mail o password non corrette.";
      messaggio("#mLogin", m, false); scuoti($("#formLogin"));
      if (/confirm/i.test(r.error.message) && !troppe(r.error)) { mailDaConfermare = mailL; $("#rinviaLogin").classList.remove("nascosto"); }
      return;
    }
    await entra();
  });

  $("#dimenticata").addEventListener("click", async function () {
    var mail = $("#lMail").value.trim().toLowerCase();
    if (!/@lcavour\.it$/.test(mail)) { messaggio("#mLogin", "Scrivi prima la tua mail istituzionale.", false); return; }
    var r = await sb.auth.resetPasswordForEmail(mail, { redirectTo: CFG.HUB + "/" });
    if (r && r.error && erroreMail(r.error)) { messaggio("#mLogin", erroreMail(r.error), false); return; }
    messaggio("#mLogin", "Se la mail è registrata, ti abbiamo inviato il link per cambiare password (controlla anche lo spam).", true);
  });

  // ---------- Registrazione ----------
  $("#formReg").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!$("#rOk").checked) { messaggio("#mReg", "Devi accettare termini e informativa per continuare.", false); return; }
    var nomeOk = $("#rNome").value.trim().length > 0, cognomeOk = $("#rCognome").value.trim().length > 0;
    $("#rNome").setAttribute("aria-invalid", String(!nomeOk)); $("#rCognome").setAttribute("aria-invalid", String(!cognomeOk));
    if (!nomeOk || !cognomeOk) { messaggio("#mReg", "Scrivi nome e cognome: servono per mostrarti ai compagni di classe.", false); scuoti($("#formReg")); return; }
    if (!controllaRegistrazione()) { messaggio("#mReg", "Controlla i campi evidenziati.", false); scuoti($("#formReg")); return; }
    var btn = $("#bReg"); caricamento(btn, true); messaggio("#mReg", "", true);
    var mail = $("#rMail").value.trim().toLowerCase();
    var r = await sb.auth.signUp({
      email: mail, password: $("#rPass").value,
      options: {
        data: {
          nome: $("#rNome").value.trim(), cognome: $("#rCognome").value.trim(),
          consents: [
            { document: "eta14", version: "2026-12-09" },
            { document: "termini", version: "2026-12-09" },
            { document: "privacy", version: "2026-12-09" }
          ]
        },
        emailRedirectTo: CFG.HUB + "/"
      }
    });
    caricamento(btn, false);
    // Stessa risposta in ogni caso: non riveliamo se la mail è già registrata
    if (r.error && !/already|registered/i.test(r.error.message)) { messaggio("#mReg", erroreMail(r.error) || "Registrazione non riuscita. Riprova tra poco.", false); return; }
    mailDaConfermare = mail; messaggio("#mConferma", "", true);
    $("#mailInviata").textContent = mail;
    $("#formReg").classList.add("nascosto");
    $("#formLogin").classList.add("nascosto");
    $("#ok-mail").classList.remove("nascosto");
  });

  // ---------- Dopo l'accesso ----------
  async function entra() {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return false;
    utente = s.user;
    var st = (await sb.rpc("stato_accesso")).data;
    if (st === "revocato") { await sb.auth.signOut(); utente = null; return false; }
    if (st === "sospeso") { profilo = { sospeso: true }; barraUtente(true); mostraApp(); document.documentElement.dataset.ok = "1"; return true; }
    var r = await sb.from("mio_profilo").select("nome,cognome,anno,sezione").eq("id", utente.id).maybeSingle();
    profilo = r.data || null;
    barraUtente(true);
    aggiornaSaluto();
    if (!profilo || !profilo.anno || !profilo.sezione) { apriClasse(); }
    else { mostraApp(); }
    document.documentElement.dataset.ok = "1";
    return true;
  }

  // ---------- Popup classe e sezione (obbligatorio, non si chiude) ----------
  var annoScelto = null, sezScelta = null;
  function apriClasse() {
    annoScelto = null; sezScelta = null; $("#salvaClasse").disabled = true;
    $$("#modClasse input").forEach(function (i) { i.checked = false; });
    $("#modClasse").classList.add("on");
    vista("app");
    $("#dash").innerHTML = "";
  }
  $$("input[name=anno]").forEach(function (i) { i.addEventListener("change", function () { annoScelto = Number(i.value); aggiornaClasse(); }); });
  $$("input[name=sez]").forEach(function (i) { i.addEventListener("change", function () { sezScelta = i.value; aggiornaClasse(); }); });
  function aggiornaClasse() { $("#salvaClasse").disabled = !(annoScelto && sezScelta); }
  $("#salvaClasse").addEventListener("click", async function () {
    var btn = $("#salvaClasse"); btn.disabled = true; messaggio("#mClasse", "Salvo…", true);
    var r = await sb.from("mio_profilo").update({ anno: annoScelto, sezione: sezScelta }).eq("id", utente.id);
    if (r.error) { btn.disabled = false; messaggio("#mClasse", "Non riesco a salvare. Riprova.", false); return; }
    profilo = Object.assign({}, profilo, { anno: annoScelto, sezione: sezScelta });
    $("#modClasse").classList.remove("on");
    mostraApp();
  });

  // ---------- Le app ----------
  // ---------- Dashboard ----------
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var schede = {};
  function mostraApp() {
    vista("app");
    if (profilo && profilo.sospeso) {
      $("#dash").innerHTML = '<div class="cav-card vuoto-d" style="max-width:560px;margin:0 auto"><div style="font-size:3rem">⛔</div><h2 class="cav-display" style="color:var(--cav-yellow)">Account sospeso</h2><p>Il tuo account è momentaneamente sospeso. Per informazioni contatta la segreteria o il gestore del progetto.</p></div>';
      return;
    }
    var nome = esc((profilo && profilo.nome) || "studente");
    $("#dash").innerHTML =
      '<div class="dash-head cav-enter"><div><h2 class="cav-display">' + salutoOra() + ', ' + nome + '</h2>' +
      '<p>Classe ' + esc(profilo.anno) + ' · sezione ' + esc(profilo.sezione) + '</p></div></div>' +
      '<nav class="dash-tabs" role="tablist" aria-label="Sezioni">' +
      '<button role="tab" aria-selected="true" data-t="app" type="button">Le mie app</button>' +
      '<button role="tab" aria-selected="false" data-t="profilo" type="button">Profilo</button>' +
      '<button role="tab" aria-selected="false" data-t="guida" type="button">Guida</button>' +
      '<button role="tab" aria-selected="false" data-t="privacy" type="button">Privacy e dati</button>' +
      '<button role="tab" aria-selected="false" data-t="admin" type="button" id="tabAdmin" hidden>Amministrazione</button></nav>' +
      '<div id="pannello"></div>';
    $$(".dash-tabs button").forEach(function (b) { b.addEventListener("click", function () { vaiTab(b.dataset.t); }); });
    vaiTab("app");
    verificaAdmin();
  }
  function vaiTab(t) {
    $$(".dash-tabs button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.t === t)); });
    var p = $("#pannello"); p.className = "pannello-d";
    if (t === "app") pannelloApp();
    if (t === "profilo") pannelloProfilo();
    if (t === "guida") pannelloGuida();
    if (t === "privacy") pannelloPrivacy();
    if (t === "admin") pannelloAdmin();
  }
  function salutoOra() { var h = new Date().getHours(); return h < 5 ? "Buonanotte" : h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera"; }
  function ultimaApp() { try { var u = localStorage.getItem("cav_ultima_app"); return CFG.APPS[u] ? u : null; } catch (e) { return null; } }
  function guidaVista() { try { return localStorage.getItem("cav_guida_hub_v1") === "1"; } catch (e) { return false; } }
  function pannelloGuida() {
    try { localStorage.setItem("cav_guida_hub_v1", "1"); } catch (e) { /* */ }
    $("#pannello").innerHTML = '<div class="cav-card" style="padding:22px"><h3 class="cav-display" style="margin-top:0">Come funziona</h3>' +
      '<ol style="line-height:1.7"><li><b>Un solo account</b> per tutte le app: entri qui e apri l\'app che ti serve da <b>Le mie app</b>.</li>' +
      '<li>L\'app si apre in pochi secondi. Se vedi <b>«Sei in coda»</b> ci sono molti accessi insieme: aspetta, riprova da sola per qualche minuto.</li>' +
      '<li>Il lavoro si salva nel tuo account (non nel dispositivo): puoi riprenderlo da un altro telefono o computer. In ogni app il pulsante <b>?</b> o <b>Come si usa</b> riapre la sua guida.</li>' +
      '<li><b>Esci</b> dal menu in alto: disconnette l\'Hub e le app. Se la sessione scade, riapri l\'app dall\'Hub.</li>' +
      '<li>Le app AI (Arena, Audio, Classics, Materials) possono sbagliare e hanno un limite orario di richieste. <b>Non inserire dati personali tuoi o di altri.</b></li>' +
      '<li>Da <b>Privacy e dati</b> puoi scaricare i tuoi dati o cancellare l\'account.</li></ol>' +
      '<p><a class="cav-btn cav-btn--ghost" href="guida.html" target="_blank" rel="noopener">Guida completa e problemi comuni</a></p></div>';
  }
  function pannelloApp() {
    var ult = ultimaApp();
    var riprendi = ult ? '<div class="cav-card riprendi cav-enter" style="--c:' + CFG.APPS[ult].colore + '"><span class="ico" aria-hidden="true">' + CFG.APPS[ult].icona + '</span><div><small>Riprendi da dove eri</small><b>' + esc(CFG.APPS[ult].nome) + '</b></div><button class="cav-btn" type="button" data-apri="' + ult + '">Continua</button></div>' : "";
    var html = Object.keys(CFG.APPS).map(function (k, i) {
      var a = CFG.APPS[k];
      return '<article class="cav-card cav-card--hover card-app cav-enter" style="--c:' + a.colore + ';animation-delay:' + (i * 0.08) + 's">' + (k === ult ? '<span class="ultima">Ultima usata</span>' : '') +
        '<span class="ico">' + a.icona + '</span><h3>' + esc(a.nome) + '</h3><p class="motto">' + esc(a.motto) + '</p>' +
        '<ul>' + a.punti.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + '</ul>' +
        '<button class="cav-btn" data-apri="' + k + '" type="button">Apri ' + esc(a.nome) + '</button></article>';
    }).join("");
    var primo = guidaVista() ? '' : '<div class="cav-card cav-enter" style="padding:14px 18px;margin-bottom:14px"><b>Prima volta qui?</b> Apri la scheda <b>Guida</b>: ti spiega in un minuto come funziona la suite.</div>';
    $("#pannello").innerHTML = primo + riprendi + '<div class="griglia-app">' + html + '</div><h3 class="cav-display" style="margin:30px 0 12px;font-size:1.2rem">Le tue valutazioni</h3><div id="voti"></div>';
    $$("[data-apri]").forEach(function (b) { b.addEventListener("click", function () { apri(b.dataset.apri); }); });
    caricaVoti();
    if (appRichiesta) { var ap = appRichiesta; appRichiesta = null; apri(ap); }
  }
  async function caricaVoti() {
    var r = await sb.from("valutazioni_suite").select("app,stars,comment,updated_at").eq("user_id", utente.id).order("updated_at", { ascending: false });
    var box = $("#voti");
    if (!box) return;
    if (r.error || !r.data || !r.data.length) { box.innerHTML = '<div class="cav-card vuoto-d">Non hai ancora valutato nessuna app. Compare un popup dopo due minuti di utilizzo.</div>'; return; }
    box.innerHTML = r.data.map(function (v) {
      var nomeApp = (CFG.APPS[v.app] || { nome: v.app }).nome;
      return '<div class="cav-card card-voti"><div><b>' + esc(nomeApp) + '</b><div class="stelle-piccole">' + "★".repeat(v.stars) + "☆".repeat(5 - v.stars) + '</div>' +
        (v.comment ? '<div style="color:var(--cav-muted);font-size:.9rem;margin-top:4px">' + esc(v.comment) + '</div>' : '') + '</div></div>';
    }).join("");
  }
  function pannelloProfilo() {
    var opzAnno = [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '"' + (profilo.anno === n ? " selected" : "") + ">" + n + "</option>"; }).join("");
    var opzSez = "ABCDEFGH".split("").map(function (l) { return '<option value="' + l + '"' + (profilo.sezione === l ? " selected" : "") + ">" + l + "</option>"; }).join("");
    $("#pannello").innerHTML =
      '<div class="cav-card" style="padding:22px"><h3 class="cav-display" style="margin-top:0">Il tuo profilo</h3>' +
      '<div class="riga"><div class="campo-d"><label for="pNome">Nome</label><input id="pNome" maxlength="80" value="' + esc(profilo.nome) + '"></div>' +
      '<div class="campo-d"><label for="pCognome">Cognome</label><input id="pCognome" maxlength="80" value="' + esc(profilo.cognome) + '"></div>' +
      '<div class="campo-d"><label for="pAnno">Classe</label><select id="pAnno">' + opzAnno + '</select></div>' +
      '<div class="campo-d"><label for="pSez">Sezione</label><select id="pSez">' + opzSez + '</select></div></div>' +
      '<button class="cav-btn cav-btn--shine" id="pSalva" type="button" style="margin-top:16px">Salva modifiche</button>' +
      '<p class="messaggio" id="pMsg" role="status"></p></div>';
    $("#pSalva").addEventListener("click", async function () {
      var nome = $("#pNome").value.trim(), cognome = $("#pCognome").value.trim();
      if (!nome || !cognome) { messaggio("#pMsg", "Nome e cognome non possono essere vuoti.", false); return; }
      var r = await sb.from("mio_profilo").update({ nome: nome, cognome: cognome, anno: Number($("#pAnno").value), sezione: $("#pSez").value }).eq("id", utente.id);
      if (r.error) { messaggio("#pMsg", "Modifica non salvata. Riprova.", false); return; }
      profilo = Object.assign({}, profilo, { nome: nome, cognome: cognome, anno: Number($("#pAnno").value), sezione: $("#pSez").value });
      aggiornaSaluto();
      messaggio("#pMsg", "Profilo aggiornato.", true);
    });
  }
  function pannelloPrivacy() {
    $("#pannello").innerHTML =
      '<div class="cav-card" style="padding:22px;margin-bottom:14px"><h3 class="cav-display" style="margin-top:0">Documenti</h3>' +
      '<p style="color:var(--cav-muted)">Informativa privacy, termini di utilizzo, cookie e contatti sono sempre disponibili.</p>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><a class="cav-btn cav-btn--ghost" href="informativa.html" target="_blank" rel="noopener">Informativa</a>' +
      '<a class="cav-btn cav-btn--ghost" href="termini.html" target="_blank" rel="noopener">Termini</a>' +
      '<a class="cav-btn cav-btn--ghost" href="cookie.html" target="_blank" rel="noopener">Cookie</a></div></div>' +
      '<div class="cav-card" style="padding:22px;margin-bottom:14px"><h3 class="cav-display" style="margin-top:0">I tuoi dati</h3>' +
      '<p style="color:var(--cav-muted)">Scarica una copia dei dati che la piattaforma conserva su di te, in formato JSON.</p>' +
      '<button class="cav-btn" id="dScarica" type="button">Scarica i miei dati</button><p class="messaggio" id="dMsg" role="status"></p></div>' +
      '<div class="cav-card zona-pericolo" style="padding:22px"><h3 class="cav-display" style="margin-top:0">Elimina account</h3>' +
      '<p style="color:var(--cav-muted)">Cancella l\'account e tutti i dati collegati. L\'operazione non si annulla. Per confermare scrivi <b>ELIMINA</b>.</p>' +
      '<div class="campo-d"><input id="dConferma" autocomplete="off" aria-label="Scrivi ELIMINA per confermare"></div>' +
      '<button class="cav-btn cav-btn--pink" id="dElimina" type="button" disabled>Elimina definitivamente</button><p class="messaggio" id="dMsg2" role="status"></p></div>';
    $("#dScarica").addEventListener("click", async function () {
      var r = await sb.rpc("export_my_data");
      if (r.error) { messaggio("#dMsg", "Esportazione non riuscita. Riprova.", false); return; }
      var dati = r.data;
      // Trascrizioni di Cav Audio: tabella della proposta 022, letta con le regole di sicurezza dell'utente
      var tr = await sb.from("audio_trascrizioni").select("id,data,updated_at");
      if (!tr.error) dati = Object.assign({}, dati, { audio_trascrizioni: tr.data });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(dati, null, 1)], { type: "application/json" }));
      a.download = "cav-miei-dati.json"; a.click(); messaggio("#dMsg", "Dati esportati.", true);
    });
    $("#dConferma").addEventListener("input", function () { $("#dElimina").disabled = $("#dConferma").value.trim() !== "ELIMINA"; });
    $("#dElimina").addEventListener("click", async function () {
      var r = await sb.rpc("elimina_il_mio_account");
      if (r.error) { messaggio("#dMsg2", "Eliminazione non riuscita: riprova o scrivi alla segreteria.", false); return; }
      await sb.auth.signOut(); utente = null; profilo = null; barraUtente(false); vista("anteprima");
    });
  }
  // ---------- Amministrazione: visibile solo se il server conferma il ruolo admin ----------
  async function verificaAdmin() {
    var r = await sb.rpc("admin_statistiche");
    if (!r.error && r.data) { $("#tabAdmin").hidden = false; }
  }
  async function pannelloAdmin() {
    var p = $("#pannello");
    p.innerHTML = '<div class="cav-card" style="padding:20px"><div class="riga" style="grid-template-columns:2fr 1fr 1fr">' +
      '<div class="campo-d"><label for="aCerca">Cerca</label><input id="aCerca" placeholder="Nome, cognome o mail"></div>' +
      '<div class="campo-d"><label for="aAnno">Classe</label><select id="aAnno"><option value="">Tutte</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></div>' +
      '<div class="campo-d"><label for="aSez">Sezione</label><select id="aSez"><option value="">Tutte</option>' + "ABCDEFGH".split("").map(function (l) { return "<option>" + l + "</option>"; }).join("") + '</select></div></div>' +
      '<p style="margin:0 0 12px"><a class="cav-btn cav-btn--small" href="admin.html">Apri CAV Admin Center →</a></p>' +
      '<div id="aStat" style="margin:14px 0"></div><div style="overflow-x:auto"><table class="tabella-d"><thead><tr><th>Utente</th><th>Classe</th><th>Ruolo</th><th>Stato</th><th></th></tr></thead><tbody id="aCorpo"></tbody></table></div><p class="messaggio" id="aMsg" role="status"></p></div>';
    var stat = await sb.rpc("admin_statistiche");
    if (!stat.error && stat.data) {
      $("#aStat").innerHTML = '<div style="display:flex;gap:10px;flex-wrap:wrap">' + [
        ["Tutor in attesa", stat.data.tutor_in_attesa], ["Chat aperte", stat.data.chat_aperte], ["Gruppi attivi", stat.data.gruppi_attivi], ["Valutazione media", stat.data.valutazione_media == null ? "–" : stat.data.valutazione_media]
      ].map(function (x) { return '<span class="pillola">' + esc(x[0]) + ': <b>' + esc(x[1]) + '</b></span>'; }).join("") + '</div>';
    }
    var carica = async function () {
      var cerca = $("#aCerca").value.trim() || null, anno = $("#aAnno").value ? Number($("#aAnno").value) : null, sez = $("#aSez").value || null;
      var r = await sb.rpc("admin_utenti", { p_cerca: cerca, p_anno: anno, p_sezione: sez });
      if (r.error) { $("#aCorpo").innerHTML = '<tr><td colspan="5" class="vuoto-d">Non hai i permessi per questa sezione.</td></tr>'; return; }
      var righe = r.data || [];
      $("#aCorpo").innerHTML = righe.length ? righe.map(function (u) {
        var me = utente && u.id === utente.id;
        return '<tr><td><b>' + esc(u.nome) + ' ' + esc(u.cognome) + '</b><div style="color:var(--cav-muted);font-size:.8rem">' + esc(u.email) + '</div></td>' +
          '<td>' + esc(u.anno || "–") + esc(u.sezione || "") + '</td>' +
          '<td><span class="pillola ' + (u.ruolo === "admin" ? "admin" : "") + '">' + esc(u.ruolo) + '</span></td>' +
          '<td>' + (u.sospeso ? '<span class="pillola sosp">sospeso</span>' : '<span class="pillola">attivo</span>') + '</td>' +
          '<td>' + (me ? '' : '<button class="cav-btn cav-btn--ghost" data-sosp="' + u.id + '" data-rr="' + esc(u.ruolo) + '" data-on="' + (!u.sospeso) + '" type="button">' + (u.sospeso ? "Riattiva" : "Sospendi") + '</button> ' +
          '<button class="cav-btn cav-btn--ghost" data-ruolo="' + u.id + '" data-r="' + esc(u.ruolo) + '" type="button">' + (u.ruolo === "admin" ? "Rendi studente" : "Rendi admin") + '</button>') + '</td></tr>';
      }).join("") : '<tr><td colspan="5" class="vuoto-d">Nessun utente con questi filtri.</td></tr>';
      $$("[data-sosp]").forEach(function (b) { b.addEventListener("click", async function () {
        var rr = await sb.rpc("admin_imposta_stato", { p_user: b.dataset.sosp, p_ruolo: b.dataset.rr, p_sospeso: b.dataset.on === "true" });
        messaggio("#aMsg", rr.error ? "Operazione non riuscita." : "Stato aggiornato.", !rr.error); carica();
      }); });
      $$("[data-ruolo]").forEach(function (b) { b.addEventListener("click", async function () {
        var nuovo = b.dataset.r === "admin" ? "studente" : "admin";
        var sospeso = (righe.find(function (x) { return x.id === b.dataset.ruolo; }) || {}).sospeso || false;
        var rr = await sb.rpc("admin_imposta_stato", { p_user: b.dataset.ruolo, p_ruolo: nuovo, p_sospeso: sospeso });
        messaggio("#aMsg", rr.error ? "Operazione non riuscita." : "Ruolo aggiornato.", !rr.error); carica();
      }); });
    };
    $("#aCerca").addEventListener("input", carica); $("#aAnno").addEventListener("change", carica); $("#aSez").addEventListener("change", carica);
    carica();
  }

  var appInApertura = null;
  function passo(n, stato) {
    $$("#passPassi li").forEach(function (li) {
      var i = Number(li.dataset.p);
      li.className = i < n ? "fatto" : i === n ? stato : "";
    });
  }
  function attendi(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function apri(app) {
    var a = CFG.APPS[app], p = $("#passaggio");
    var sfida = sfidaRichiesta && sfidaRichiesta.app === app ? sfidaRichiesta.v : null;
    sfidaRichiesta = null;
    appInApertura = app;
    p.style.setProperty("--c", a.colore);
    $("#passIco").textContent = a.icona;
    $("#passTitolo").textContent = "Apro " + a.nome + "…";
    $("#passTesto").textContent = "Un attimo, ti porto dentro.";
    $("#passUltimo").textContent = "Apro " + a.nome;
    $("#passAzioni").classList.add("nascosto");
    p.querySelector(".barra").classList.remove("nascosto");
    p.classList.remove("on"); void p.offsetWidth; p.classList.add("on");
    passo(0, "attivo");
    var errore = function (titolo, testo, n) {
      passo(n, "errore");
      $("#passTitolo").textContent = titolo; $("#passTesto").textContent = testo;
      p.querySelector(".barra").classList.add("nascosto");
      $("#passAzioni").classList.remove("nascosto"); $("#passRiprova").focus();
    };
    var s = (await sb.auth.getSession()).data.session;
    if (!s) { p.classList.remove("on"); vista("accesso"); tabAccesso("login"); messaggio("#mLogin", "La sessione è scaduta: accedi di nuovo.", false); return; }
    passo(1, "attivo");
    // Senza impronta si va sull'app: se serve, la crea e torna qui
    if (!sfida) { try { localStorage.setItem("cav_ultima_app", app); } catch (e) { /* facoltativo */ } location.href = a.url + "/"; return; }
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var limite = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
    var r = null;
    try {
      var q = sb.rpc("passaggio_richiedi", { p_app: app, p_sfida: sfida });
      r = await (ctrl ? q.abortSignal(ctrl.signal) : q);
    } catch (e) { r = null; }
    clearTimeout(limite);
    if (!r || r.status === 0) { errore("Connessione non riuscita", "Il server non risponde. Controlla la rete e riprova.", 1); return; }
    if (r.status === 401) { p.classList.remove("on"); await sb.auth.signOut(); vista("accesso"); tabAccesso("login"); messaggio("#mLogin", "La sessione è scaduta: accedi di nuovo.", false); return; }
    if (r.status === 403) { errore("Manca un passaggio", "Completa classe e sezione, oppure il tuo account è sospeso o l'accesso è stato revocato.", 1); return; }
    if (r.status === 429) { errore("Troppe richieste", "Aspetta un minuto e riprova.", 1); return; }
    if (r.error) { errore("Non riesco ad aprire " + a.nome, "Riprova tra qualche secondo.", 1); return; }
    if (typeof r.data !== "string") { errore("Risposta non valida", "Riprova tra qualche secondo.", 1); return; }
    try { localStorage.setItem("cav_ultima_app", app); } catch (e) { /* facoltativo */ }
    passo(2, "attivo");
    location.href = a.url + "/#code=" + encodeURIComponent(r.data);
  }
  $("#passRiprova").addEventListener("click", function () { if (appInApertura) apri(appInApertura); });
  $("#passChiudi").addEventListener("click", function () { $("#passaggio").classList.remove("on"); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("#passAzioni").classList.contains("nascosto")) $("#passaggio").classList.remove("on"); });
  // Tornando indietro dall'app la pagina può essere ripristinata dalla cache: nascondi il passaggio
  addEventListener("pageshow", function () { $("#passaggio").classList.remove("on"); });

  $("#esci").addEventListener("click", async function () {
    // Logout globale: prima revoca tutte le sessioni delle app (serve la sessione ancora valida), poi esce dal sito principale.
    try { await sb.rpc("logout_globale"); } catch (e) { /* la revoca e' best effort: la sessione app scade comunque */ }
    await sb.auth.signOut();
    utente = null; profilo = null; barraUtente(false); vista("anteprima");
  });

  // ---------- Avvio ----------
  (async function () {
    try {
      var ok = await entra();
      if (!ok) { vista("anteprima"); if (appRichiesta) { vista("accesso"); tabAccesso("login"); messaggio("#mLogin", "Accedi per aprire " + CFG.APPS[appRichiesta].nome + ".", true); } }
      if (!ok && (arrivo.get("error_code") || arrivo.get("error"))) {
        history.replaceState(null, "", location.pathname);
        vista("accesso"); tabAccesso("login");
        messaggio("#mLogin", "Il link della mail è scaduto o è già stato usato. Prova ad accedere; se non riesci usa \"Password dimenticata\".", false);
      }
      // Chi accetta un invito non ha ancora una password
      if (ok && arrivo.get("type") === "invite") $("#modPass").classList.add("on");
    } catch (e) { console.warn(e); vista("anteprima"); }
    document.documentElement.dataset.ok = "1";
  })();

  sb.auth.onAuthStateChange(function (ev) {
    if (ev === "SIGNED_OUT") { utente = null; profilo = null; barraUtente(false); }
    if (ev === "PASSWORD_RECOVERY") { $("#modPass").classList.add("on"); setTimeout(function () { $("#nPass").focus(); }, 100); }
  });
  $("#nPass").addEventListener("input", function () { disegnaForza("#forzaNuova", $("#nPass").value); });
  $("#formNuova").addEventListener("submit", async function (e) {
    e.preventDefault();
    var pw = $("#nPass").value;
    if (pw.length < 12) { messaggio("#mNuova", "Servono almeno 12 caratteri.", false); scuoti($("#formNuova")); return; }
    var btn = $("#bNuova"); caricamento(btn, true);
    var r = await sb.auth.updateUser({ password: pw });
    caricamento(btn, false);
    if (r.error) { messaggio("#mNuova", /same|different/i.test(r.error.message) ? "Scegli una password diversa dalla precedente." : "Non riesco a salvarla. Riprova.", false); return; }
    messaggio("#mNuova", "Password aggiornata.", true);
    setTimeout(function () { $("#modPass").classList.remove("on"); entra(); }, 900);
  });
})();

// ---------- Animazioni: comparsa allo scroll, inclinazione delle schede, onda sui pulsanti ----------
(function () {
  var movimentoRidotto = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (movimentoRidotto) return;
  var osservatore = "IntersectionObserver" in window ? new IntersectionObserver(function (voci) {
    voci.forEach(function (v) { if (v.isIntersecting) { v.target.classList.add("in"); osservatore.unobserve(v.target); } });
  }, { threshold: 0.15 }) : null;
  document.querySelectorAll("[data-reveal],[data-stagger]").forEach(function (el) {
    if (el.hasAttribute("data-stagger")) {
      Array.prototype.forEach.call(el.children, function (c, i) { c.style.setProperty("--d", i); });
    }
    if (osservatore) osservatore.observe(el); else el.classList.add("in");
  });
  var barra = document.querySelector(".progresso i");
  if (barra) {
    var aggiorna = function () {
      var max = document.documentElement.scrollHeight - innerHeight;
      barra.style.transform = "scaleX(" + (max > 0 ? Math.min(1, scrollY / max) : 0) + ")";
    };
    addEventListener("scroll", aggiorna, { passive: true }); aggiorna();
  }
  var tiltDa = null, tiltInAttesa = false;
  if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) {
    document.addEventListener("pointermove", function (e) {
      var c = e.target.closest && e.target.closest(".card-app, .passo");
      if (!c) return;
      var r = c.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      tiltDa = { el: c, x: x, y: y };
      if (!tiltInAttesa) { tiltInAttesa = true; requestAnimationFrame(function () { tiltInAttesa = false; if (tiltDa) { tiltDa.el.style.transform = "perspective(900px) rotateX(" + (-tiltDa.y * 6) + "deg) rotateY(" + (tiltDa.x * 8) + "deg) translateY(-4px)"; } }); }
    });
    document.addEventListener("pointerout", function (e) {
      var c = e.target.closest && e.target.closest(".card-app, .passo");
      if (c) c.style.transform = "";
    });
  }
  document.addEventListener("pointerdown", function (e) {
    var b = e.target.closest && e.target.closest(".cav-btn");
    if (!b) return;
    var r = b.getBoundingClientRect(), o = document.createElement("span");
    var d = Math.max(r.width, r.height);
    o.className = "onda";
    o.style.width = o.style.height = d + "px";
    o.style.left = (e.clientX - r.left - d / 2) + "px";
    o.style.top = (e.clientY - r.top - d / 2) + "px";
    b.appendChild(o);
    setTimeout(function () { o.remove(); }, 700);
  });
})();
