// Controlli sui template email: struttura HTML, variabili Go di Supabase, link, risorse esterne, contrasto.
//   node scripts/test-email.mjs      (dalla cartella app-materials)
import { readFileSync, readdirSync } from "node:fs";

const radice = new URL("../../email/", import.meta.url);
let ok = 0, ko = 0;
const t = (n, c, x = "") => { c ? ok++ : ko++; if (!c) console.log("FAIL " + n + (x ? " — " + x : "")); };

// variabili attese: esattamente queste, ne' di piu' ne' di meno
const ATTESE = {
  "auth/1-conferma-registrazione": ["ConfirmationURL"], "auth/2-invito": ["ConfirmationURL"], "auth/3-codice-accesso": ["Token"],
  "auth/4-cambio-email": ["ConfirmationURL", "Email", "NewEmail"], "auth/5-reimposta-password": ["ConfirmationURL"], "auth/6-conferma-identita": ["Token"],
  "notifiche/password-cambiata": ["Email"], "notifiche/email-cambiata": ["Email", "OldEmail"], "notifiche/telefono-cambiato": ["OldPhone", "Phone"],
  "notifiche/metodo-collegato": ["Email", "Provider"], "notifiche/metodo-rimosso": ["Email", "Provider"],
  "notifiche/mfa-aggiunto": ["Email", "FactorType"], "notifiche/mfa-rimosso": ["Email", "FactorType"],
};
const trovati = ["auth", "notifiche"].flatMap((d) => readdirSync(new URL(d + "/", radice)).map((f) => `${d}/${f.replace(".html", "")}`));
t("file presenti: 6 template e 7 notifiche", JSON.stringify([...trovati].sort()) === JSON.stringify(Object.keys(ATTESE).sort()), trovati.join());

const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrasto = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const corpi = new Set(), oggetti = new Set();
for (const [nome, vars] of Object.entries(ATTESE)) {
  const h = readFileSync(new URL(nome + ".html", radice), "utf8");
  const usate = [...new Set([...h.matchAll(/\{\{ \.(\w+) \}\}/g)].map((m) => m[1]))].sort();
  t(`${nome}: variabili`, JSON.stringify(usate) === JSON.stringify([...vars].sort()), usate.join());
  t(`${nome}: nessuna sintassi Go diversa da {{ .Nome }}`, !/\{\{|\}\}/.test(h.replace(/\{\{ \.\w+ \}\}/g, "")));
  t(`${nome}: documento completo in italiano`, h.startsWith("<!DOCTYPE html>") && h.includes('<html lang="it">') && h.trim().endsWith("</html>") && /<title>.+CAV Suite<\/title>/.test(h));
  t(`${nome}: nessuna risorsa esterna, script o tracciamento`, !/<script|<link|<img|<iframe|<form|@import|url\(|src=|\son\w+=/i.test(h));
  const link = [...h.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  t(`${nome}: solo link veri`, link.every((l) => l === "{{ .ConfirmationURL }}" || l === "mailto:cav-study@proton.me" || l === "mailto:cav-apps@tutamail.com"), link.join(" "));
  t(`${nome}: nessun segnaposto`, !/TITOLO SPECIFICO|TESTO SPECIFICO|CONTENUTO SPECIFICO|MESSAGGIO DI SICUREZZA|TODO|undefined|\[object/.test(h));
  // tag bilanciati
  const pila = []; let storto = "";
  for (const m of h.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>/gi)) {
    const [, chiude, tag] = m;
    if (["meta", "br"].includes(tag)) continue;
    if (!chiude) pila.push(tag); else if (pila.pop() !== tag) { storto = tag; break; }
  }
  t(`${nome}: tag bilanciati`, !storto && pila.length === 0, storto || pila.join());
  t(`${nome}: tabelle di impaginazione dichiarate`, (h.match(/<table /g) ?? []).length === (h.match(/<table role="presentation"/g) ?? []).length);
  t(`${nome}: adattabile al telefono`, h.includes('name="viewport"') && h.includes("max-width:560px") && !/(?<!max-)width:\s*[4-9]\d\dpx/.test(h.replace(/<!--[\s\S]*?-->/g, "")));
  // ogni colore di testo contro il fondo piu' sfavorevole su cui compare
  const scuri = ["#c3c0f0", "#aaa5ff"];
  for (const m of h.matchAll(/(?<![-\w])color:(#[0-9a-f]{6})/g)) {
    const c = m[1];
    const fondo = c === "#ffffff" ? "#5750ad" : scuri.includes(c) ? "#171735" : "#f1f0fc";
    if (contrasto(c, fondo) < 4.5) t(`${nome}: contrasto ${c} su ${fondo}`, false, contrasto(c, fondo).toFixed(2));
  }
  corpi.add(h); oggetti.add(h.match(/<title>(.+)<\/title>/)?.[1]);
}
t("tutti diversi tra loro (contenuto e oggetto)", corpi.size === 13 && oggetti.size === 13);
console.log(`${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
