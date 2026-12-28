import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { Profile } from "../lib/types";
import { MATERIE } from "../lib/format";
import { getProfile } from "../lib/api";
import { toast } from "../lib/toast";
import { preparaFile, controlloRapido, mb, MAX_FILE_BYTES, type Spazio, type Esito } from "../lib/comprimi";
import { ELENCO_FORMATI } from "../lib/formati";
import { segnalaFallito } from "../lib/api-spazio";
import { caricaMateriale } from "../lib/carica";

export function Upload() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [titolo, setTitolo] = useState("");
  const [descrizione, setDescrizione] = useState("");
  const [materia, setMateria] = useState(MATERIE[0]);
  const [tag, setTag] = useState("");
  const [visibilita, setVisibilita] = useState<"classe" | "istituto">("classe");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [drag, setDrag] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [esiti, setEsiti] = useState<Esito[]>([]);
  const [spazio, setSpazio] = useState<Spazio | null>(null);
  const caricaSpazio = () => { supabase.rpc("materiali_spazio").then(({ data }) => { if (data) setSpazio(data as Spazio); }); };

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) setProfile(await getProfile(data.user.id));
    });
    caricaSpazio();
  }, []);

  function addFiles(list: FileList | File[]) {
    const arr = Array.from(list), scartati: string[] = [], buoni: File[] = [];
    for (const f of arr) { const m = controlloRapido(f); if (m) scartati.push(`${f.name}: ${m}`); else buoni.push(f); }
    setErr(scartati.length ? scartati.join(" · ") : "");
    setFiles((prev) => [...prev, ...buoni]);
    setEsiti([]); setOk("");
  }

  async function upload(e: FormEvent) {
    e.preventDefault();
    setErr(""); setOk("");
    if (!files.length) return setErr("Scegli almeno un file");
    if (visibilita === "classe" && !profile?.sezione) {
      return setErr("La tua sezione non è impostata: contatta la segreteria per assegnarla");
    }
    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sessione scaduta: accedi di nuovo");
      const tags = tag.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10);

      for (let i = 0; i < files.length; i++) {
        const orig = files[i];
        setProgress(`Preparazione ${i + 1} di ${files.length}: ${orig.name}`);
        let es: Esito;
        try { es = await preparaFile(orig, setProgress); } catch (pe) { void segnalaFallito("preparazione", (pe as Error).message); throw pe; }
        const f = es.file;
        setEsiti((x) => [...x, es]);
        if (spazio && f.size + spazio.usato_utente > spazio.quota_utente) {
          throw new Error(`Spazio personale insufficiente: ne hai usato ${mb(spazio.usato_utente)} su ${mb(spazio.quota_utente)} e questo file pesa ${mb(f.size)}. Elimina qualche materiale vecchio.`);
        }
        setProgress(`Caricamento ${i + 1} di ${files.length}: ${f.name}`);
        try {
          await caricaMateriale(f, {
            titolo: files.length === 1 && titolo.trim() ? titolo.trim() : orig.name.replace(/\.[^.]+$/, ""),
            descrizione: descrizione.trim(), materia, tag: tags, visibilita,
          });
        } catch (ue) { void segnalaFallito("upload", (ue as Error).message); throw ue; }
        // il file caricato esce dall'elenco: se uno successivo fallisce, riprovando non si duplica
        setFiles((x) => x.filter((y) => y !== orig));
      }
      setOk(`${files.length} ${files.length === 1 ? "materiale caricato" : "materiali caricati"}`);
      toast("Caricamento completato", "ok");
      setFiles([]); setTitolo(""); setDescrizione(""); setTag("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      caricaSpazio();
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <>
      <h2 className="title-grad small-title">Carica un materiale</h2>
      <ol className="passi" aria-label="Come funziona"><li><b>1</b>File</li><li><b>2</b>Dettagli</li><li><b>3</b>Visibilità</li></ol>
      <form onSubmit={upload} className="upload-form">
        <label
          className={`dropzone ${drag ? "drag" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
        >
          <span className="dropzone-icon" aria-hidden="true">☁️</span>
          <strong>Scegli o trascina i file</strong>
          <span className="muted small">Fino a {MAX_FILE_BYTES / 1024 / 1024} MB per file</span>
          <details className="formati" onClick={(e) => e.stopPropagation()}>
            <summary>Formati e limiti</summary>
            <span className="muted small">Formati: {ELENCO_FORMATI}. Immagini e PDF vengono ottimizzati (il testo dei PDF resta selezionabile). Limite: {MAX_FILE_BYTES / 1024 / 1024} MB per file dopo la compressione{spazio ? `, ${mb(spazio.quota_utente)} di spazio personale (usati ${mb(spazio.usato_utente)})` : ""}.</span>
          </details>
          <input type="file" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
          <span className="btn btn-sm" style={{ marginTop: 10 }}>Scegli file</span>
        </label>
        <label className="btn btn-sm btn-ghost foto-btn">
          📷 Scatta una foto agli appunti
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
        </label>

        {files.length > 0 && (
          <ul className="list">
            {files.map((f, i) => (
              <li key={i} className="card file-row">
                <span>{f.name} <span className="muted small">({(f.size / 1024 / 1024).toFixed(2)} MB)</span></span>
                <button type="button" className="pill" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button>
              </li>
            ))}
          </ul>
        )}

        <div className="card">
          {files.length <= 1 && (
            <label>Titolo (facoltativo, default: nome file)
              <input value={titolo} onChange={(e) => setTitolo(e.target.value)} maxLength={150} />
            </label>
          )}
          <label>Materia
            <select value={materia} onChange={(e) => setMateria(e.target.value)}>
              {MATERIE.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label>Descrizione
            <textarea rows={3} value={descrizione} onChange={(e) => setDescrizione(e.target.value)} maxLength={2000} />
          </label>
          <label>Argomenti (tag separati da virgola)
            <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="sintassi, verifica, 2026" enterKeyHint="done" />
            <span className="muted small">Servono per ritrovare il materiale con il filtro “Argomento”.</span>
          </label>

          <fieldset style={{ border: "none", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend className="muted small" style={{ marginBottom: 6 }}>Chi può vederlo</legend>
            <label className="check">
              <input type="radio" name="vis" checked={visibilita === "classe"} onChange={() => setVisibilita("classe")} />
              Solo la mia sezione {profile?.sezione ? `(${profile.sezione})` : "(sezione non impostata)"}
            </label>
            <label className="check">
              <input type="radio" name="vis" checked={visibilita === "istituto"} onChange={() => setVisibilita("istituto")} />
              Tutto l'istituto Cavour
            </label>
          </fieldset>
        </div>

        <div className={`sticky-azione ${files.length ? "con-file" : ""}`}><button className="btn btn-big" disabled={busy || !files.length} aria-busy={busy}>
          {busy ? progress || "Caricamento…" : files.length ? `Carica ${files.length === 1 ? "il file" : files.length + " file"}` : "Scegli prima un file"}
        </button></div>
      </form>

      {esiti.length > 0 && (
        <ul className="list">{esiti.map((x, i) => (
          <li key={i} className="card small">{x.file.name}: {mb(x.originale)} → {mb(x.finale)}{x.originale > x.finale ? ` (risparmio ${Math.round((1 - x.finale / x.originale) * 100)}%)` : ""} · {x.nota}</li>
        ))}</ul>
      )}
      {spazio && <p className="muted small">Spazio personale: {mb(spazio.usato_utente)} usati su {mb(spazio.quota_utente)} · disponibili {mb(Math.max(0, spazio.quota_utente - spazio.usato_utente))}</p>}
      {err && <p className="err" role="alert">⚠️ {err}</p>}
      {ok && <p className="notice" role="status">✅ {ok}. <a href="#/library">Vai alla biblioteca</a></p>}
      <p className="muted small">I file vengono conservati in modo privato e mostrati solo a chi ha il diritto di vederli. Non caricare audio o video (non consentiti), materiali protetti da copyright o dati personali di terzi.</p>
    </>
  );
}
