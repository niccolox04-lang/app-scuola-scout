import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import type { Comment, Material, Profile, Version } from "../lib/types";
import { KIND_LABEL, fmtBytes, fmtDate, kindOf } from "../lib/format";
import { eliminaMateriale } from "../lib/carica";
import { getProfile } from "../lib/api";
import { toast } from "../lib/toast";
import { Preview } from "../components/Preview";
import { Stars } from "../components/Stars";
import { CavArenaExport } from "../components/CavArenaExport";
import { AiStudio } from "../components/AiStudio";
import { Derivati } from "../components/Derivati";
import { docxToHtml, pdfToText } from "../lib/extract";

const MOTIVI = ["Contenuto inappropriato", "Materiale non autorizzato (copyright)", "Dati personali di terzi", "Non pertinente", "Altro"];

export function MaterialDetail({ id }: { id: string }) {
  const [m, setM] = useState<Material | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [docHtml, setDocHtml] = useState("");
  const [raccolte, setRaccolte] = useState<{ id: string; nome: string }[]>([]);
  const [scelta, setScelta] = useState("");
  const [uid, setUid] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [fav, setFav] = useState(false);
  const [myStars, setMyStars] = useState(0);
  const [comments, setComments] = useState<Comment[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [body, setBody] = useState("");
  const [motivo, setMotivo] = useState(MOTIVI[0]);
  const [msg, setMsg] = useState("");
  const [errFile, setErrFile] = useState("");
  const [busy, setBusy] = useState(false);
  const [derivReload, setDerivReload] = useState(0);
  const notify = (t: string) => {
    if (!t) return;
    const err = /non|errore|già|riprova|impossibil|scad|troppo|limite/i.test(t);
    toast(t, err ? "err" : "ok");
  };

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setUid(user.id);
    setProfile(await getProfile(user.id));

    const { data, error } = await supabase.from("materiali_vista").select("*").eq("id", id).maybeSingle();
    if (error || !data) { setMsg("Materiale non trovato o non visibile."); return; }
    const mat = data as Material;
    setM(mat);

    const [sig, f, r, c, v] = await Promise.all([
      supabase.storage.from("materiali").createSignedUrl(mat.file_path, 300),
      supabase.from("materiali_preferiti").select("materiale_id").eq("user_id", user.id).eq("materiale_id", id).maybeSingle(),
      supabase.from("materiali_voti").select("stars").eq("materiale_id", id).eq("user_id", user.id).maybeSingle(),
      supabase.from("materiali_commenti").select("id,user_id,body,created_at").eq("materiale_id", id).order("created_at"),
      supabase.from("materiali_versioni").select("id,versione,file_path,file_nome,dimensione,created_at").eq("materiale_id", id).order("versione", { ascending: false }),
    ]);

    let signed = sig.data?.signedUrl ?? "";
    setErrFile(signed ? "" : "Il file non è al momento disponibile.");
    if (["pdf", "image", "audio", "video"].includes(kindOf(mat.mime, mat.file_nome)) && signed) {
      // Il file passa dal browser e viene riproposto con il tipo MIME deciso da noi:
      // così un file malevolo non può essere eseguito come pagina web.
      try {
        const res = await fetch(signed);
        if (!res.ok) throw new Error(String(res.status));
        setUrl(URL.createObjectURL(new Blob([await res.blob()], { type: mat.mime })));
      } catch {
        signed = "";
        setUrl("");
        setErrFile("Anteprima non riuscita: riprova a ricaricare la pagina.");
      }
    } else {
      setUrl(signed);
    }
    setFav(!!f.data);
    setMyStars(r.data?.stars ?? 0);
    setComments((c.data ?? []) as Comment[]);
    setVersions((v.data ?? []) as Version[]);

    const k = kindOf(mat.mime, mat.file_nome);
    setText("");
    setDocHtml("");
    try {
      if (k === "text" && signed && mat.dimensione < 2 * 1024 * 1024) {
        setText(await (await fetch(signed)).text());
      }
      if (k === "pdf" && signed && mat.dimensione < 15 * 1024 * 1024) {
        setText(await pdfToText(signed));
      }
      if (k === "office" && signed && mat.dimensione < 10 * 1024 * 1024 && /\.docx$/i.test(mat.file_nome)) {
        setDocHtml(await docxToHtml(signed));
      }
    } catch {
      // L'anteprima del testo è facoltativa: il file resta scaricabile
    }

    const rc = await supabase.from("materiali_raccolte").select("id,nome").order("nome");
    setRaccolte((rc.data ?? []) as { id: string; nome: string }[]);

    const ids = [mat.owner_id, ...(c.data ?? []).map((x: any) => x.user_id)];
    const pn = await supabase.from("materiali_profili_pubblici").select("id,nome,cognome_iniziale,sezione").in("id", ids);
    setNames(Object.fromEntries((pn.data ?? []).map((p: any) => [p.id, `${p.nome} ${p.cognome_iniziale}${p.sezione ? ` · ${p.sezione}` : ""}`])));
  }

  useEffect(() => { load(); }, [id]);
  // Libera la memoria delle anteprime quando cambiano o si lascia la pagina
  useEffect(() => () => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); }, [url]);

  const kind = m ? kindOf(m.mime, m.file_nome) : "other";
  const isOwner = !!m && m.owner_id === uid;
  const isAdmin = profile?.ruolo === "admin";
  const isStaff = profile?.ruolo === "admin" || profile?.ruolo === "docente";

  async function scarica(percorso: string, nome: string): Promise<boolean> {
    const { data, error } = await supabase.storage.from("materiali").createSignedUrl(percorso, 300, { download: nome });
    if (error || !data) { toast("Download non riuscito: il file non è disponibile o non hai il permesso.", "err"); return false; }
    window.location.href = data.signedUrl;
    return true;
  }

  async function download() {
    if (!m) return;
    // il contatore non deve impedire il download
    if (await scarica(m.file_path, m.file_nome)) await supabase.rpc("materiali_registra_download", { p_id: m.id });
  }

  async function toggleFav() {
    const { error } = fav
      ? await supabase.from("materiali_preferiti").delete().eq("user_id", uid).eq("materiale_id", id)
      : await supabase.from("materiali_preferiti").insert({ user_id: uid, materiale_id: id });
    if (error) return toast("Preferiti non aggiornati: riprova.", "err");
    setFav(!fav);
  }

  async function rate(n: number) {
    const { error } = await supabase.from("materiali_voti").upsert(
      { materiale_id: id, user_id: uid, stars: n },
      { onConflict: "materiale_id,user_id" }
    );
    if (error) return notify(error.message);
    setMyStars(n);
    load();
  }

  async function sendComment(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    const { error } = await supabase.from("materiali_commenti").insert({ materiale_id: id, user_id: uid, body: body.trim() });
    if (error) return notify(error.message);
    setBody("");
    load();
  }

  async function deleteComment(cid: string) {
    const { data, error } = await supabase.from("materiali_commenti").delete().eq("id", cid).select("id");
    if (error || !data?.length) return toast("Commento non eliminato.", "err");
    load();
  }

  async function report(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("materiali_segnalazioni").insert({ materiale_id: id, user_id: uid, motivo });
    notify(error ? "Hai già segnalato questo materiale" : "Segnalazione inviata. Grazie.");
  }

  async function toggleHidden() {
    if (!m) return;
    const { error } = await supabase.from("materiali_materiali").update({ nascosto: !m.nascosto }).eq("id", id);
    if (error) return notify(error.message);
    load();
  }

  async function removeMaterial() {
    if (!m || !confirm("Eliminare definitivamente il materiale e tutte le sue versioni?")) return;
    setBusy(true);
    try {
      const esito = await eliminaMateriale(id);
      toast(esito.file_rimasti ? "Materiale eliminato. La rimozione del file sarà completata dalla pulizia automatica." : "Materiale eliminato", "ok");
      window.location.hash = "#/library";
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  async function togglePin() {
    if (!m) return;
    const { error } = await supabase.from("materiali_materiali").update({ in_evidenza: !m.in_evidenza }).eq("id", id);
    if (error) return notify(error.message);
    load();
  }

  async function addToRaccolta() {
    if (!scelta) return;
    const { error } = await supabase.from("materiali_raccolta_contenuti").insert({ raccolta_id: scelta, materiale_id: id });
    notify(error ? (error.code === "23505" ? "È già nella raccolta" : error.message) : "Aggiunto alla raccolta");
  }

  if (!m) return <p className="card center">{msg || "Caricamento…"}</p>;

  return (
    <>
      <a href="#/library" className="back">← Torna alla biblioteca</a>

      <section className="card">
        <h2 className="title-grad small-title">{m.titolo}</h2>
        <div className="pills-sm">
          <span className="chip">{m.materia}</span>
          <span className="chip">{KIND_LABEL[kind]}</span>
          <span className="chip">{m.visibilita === "istituto" ? "Istituto" : `Sezione ${m.sezione}`}</span>
          <span className="chip">v{m.versione}</span>
        </div>
        {m.descrizione && <p style={{ margin: 0 }}>{m.descrizione}</p>}
        {m.tag?.length > 0 && <div className="pills-sm">{m.tag.map((t) => <span key={t} className="chip">#{t}</span>)}</div>}
        <p className="muted small" style={{ margin: 0 }}>
          Caricato da {names[m.owner_id] ?? "—"} · {fmtDate(m.created_at)} · {fmtBytes(m.dimensione)} · ⬇ {m.download_count}
        </p>
        {m.nascosto && <p className="err" style={{ margin: 0 }}>⚠️ Materiale nascosto dalla moderazione</p>}
        <div className="actions det-azioni">
          <button className="btn" onClick={download}>⬇ Scarica</button>
          <button className="pill" onClick={toggleFav} aria-pressed={fav}>{fav ? "★ Nei preferiti" : "☆ Preferito"}</button>
        </div>
      </section>

      {errFile ? <p className="card err" role="alert">{errFile}</p> : <Preview kind={kind} url={url} name={m.file_nome} text={text} html={docHtml} />}

      <CavArenaExport items={[m]} />

      <section className="card">
        <h3>Il tuo voto</h3>
        <Stars value={myStars} onChange={rate} />
        <p className="muted small" style={{ margin: 0 }}>Media {m.voto_medio || "–"} su {m.voti_count} voti</p>
      </section>

      {(kind === "text" || kind === "pdf") && (
        <AiStudio
          materialId={id}
          materialTitle={m.titolo}
          uid={uid}
          text={text}
          onCreated={() => setDerivReload((x) => x + 1)}
        />
      )}

      <Derivati materialId={id} uid={uid} ruolo={profile?.ruolo ?? "studente"} reloadKey={derivReload} />

      <section className="card">
        <h3>Commenti ({comments.length})</h3>
        {comments.map((c) => (
          <div key={c.id} className="comment">
            <div className="comment-meta">
              <strong style={{ color: "var(--text)" }}>{names[c.user_id] ?? "—"}</strong> · {fmtDate(c.created_at)}
              {(c.user_id === uid || isAdmin) && (
                <button className="pill" style={{ marginLeft: 8, padding: "2px 8px" }} onClick={() => deleteComment(c.id)}>Elimina</button>
              )}
            </div>
            <p style={{ margin: "4px 0 0" }}>{c.body}</p>
          </div>
        ))}
        <form onSubmit={sendComment} style={{ display: "flex", gap: 8 }}>
          <input placeholder="Scrivi un commento…" value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} />
          <button className="btn btn-sm">Invia</button>
        </form>
      </section>

      <details className="card altro">
        <summary>Versioni e segnalazioni</summary>
      <h3>Versioni</h3>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>v{m.versione} (attuale) · {m.file_nome} · <button className="pill" onClick={download}>Scarica</button></li>
          {versions.map((v) => (
            <li key={v.id}>v{v.versione} · {v.file_nome} · {fmtBytes(v.dimensione)} · <button className="pill" onClick={() => scarica(v.file_path, v.file_nome)}>Scarica</button></li>
          ))}
        </ul>

      <h3>Segnala un problema</h3>
        <form onSubmit={report} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            {MOTIVI.map((x) => <option key={x}>{x}</option>)}
          </select>
          <button className="pill" style={{ alignSelf: "flex-start" }}>Invia segnalazione</button>
        </form>

      </details>

      <section className="card">
        <h3>Aggiungi a una raccolta</h3>
        {raccolte.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>Non hai ancora raccolte: creane una dalla sezione Raccolte.</p>
        ) : (
          <div className="row">
            <select value={scelta} onChange={(e) => setScelta(e.target.value)}>
              <option value="">Scegli una raccolta…</option>
              {raccolte.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
            </select>
            <button className="pill" disabled={!scelta} onClick={addToRaccolta}>Aggiungi</button>
          </div>
        )}
      </section>

      {isStaff && (
        <section className="card">
          <h3>Staff</h3>
          <button className="pill" style={{ alignSelf: "flex-start" }} onClick={togglePin}>
            {m.in_evidenza ? "📌 Togli dall'evidenza" : "📌 Fissa in evidenza"}
          </button>
        </section>
      )}

      {isOwner && (
        <section className="card">
          <h3>Sostituzione del file</h3>
          {/* versioning sospeso sul database (026): nessun controllo di caricamento finche' non sara' riattivato */}
          <p className="notice" role="status" style={{ margin: 0 }}>La sostituzione del file è temporaneamente non disponibile.</p>
          <p className="muted small" style={{ margin: 0 }}>Il file attuale resta consultabile e scaricabile. Per condividere un file aggiornato puoi <a href="#/upload">caricarlo come nuovo materiale</a>.</p>
        </section>
      )}

      {(isOwner || isAdmin) && (
        <section className="card">
          <h3>Gestione</h3>
          <div className="actions">
            <button className="pill" disabled={busy} onClick={removeMaterial}>{busy ? "Elimino…" : "🗑 Elimina materiale"}</button>
            {isAdmin && (
              <button className="pill" onClick={toggleHidden}>{m.nascosto ? "👁 Ripristina" : "🚫 Nascondi"}</button>
            )}
          </div>
        </section>
      )}

    </>
  );
}
