import { useState } from "react";
import { supabase } from "../lib/supabase";
import { toast } from "../lib/toast";
import { CAV_ARENA_URL } from "../lib/format";

export type ExportItem = {
  id: string;
  titolo: string;
  file_path: string;
  file_nome: string;
  mime: string;
  dimensione: number;
};

// Formati che Cav Arena accetta: PDF, testo, Markdown e immagini
const compatibile = (mime: string) =>
  mime === "application/pdf" || mime === "text/plain" || mime === "text/markdown" || mime.startsWith("image/");

const MAX_FILE = 5;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function CavArenaExport({ items, title = "Verifica su Cav Arena" }: { items: ExportItem[]; title?: string }) {
  const supportati = items.filter((i) => compatibile(i.mime)).slice(0, MAX_FILE);
  const esclusi = items.length - supportati.length;
  const [consenso, setConsenso] = useState(false);
  const [busy, setBusy] = useState(false);
  const puoCondividere = typeof navigator !== "undefined" && "share" in navigator && "canShare" in navigator;
  const disabilitato = busy || !consenso || supportati.length === 0;

  async function linkFirmato(it: ExportItem): Promise<string | null> {
    const { data } = await supabase.storage.from("materiali").createSignedUrl(it.file_path, 300, { download: it.file_nome });
    return data?.signedUrl ?? null;
  }

  // Cav Arena si apre subito, durante il clic, così il browser non blocca la scheda
  async function scaricaEApri() {
    if (!consenso) return toast("Conferma l'invio dei file prima di continuare", "err");
    setBusy(true);
    window.open(CAV_ARENA_URL, "_blank", "noopener,noreferrer");
    try {
      let pronti = 0;
      for (const it of supportati) {
        const url = await linkFirmato(it);
        if (!url) continue;
        pronti++;
        const a = document.createElement("a");
        a.href = url;
        a.download = it.file_nome;
        document.body.appendChild(a);
        a.click();
        a.remove();
        await pausa(400); // i download multipli vanno distanziati, o il browser li blocca
      }
      if (pronti < supportati.length) toast(`${supportati.length - pronti} file non scaricati: non sono disponibili`, "err");
      if (pronti) toast(`${pronti} file pronti: caricali nell'area di Cav Arena`, "ok");
    } catch {
      toast("Non sono riuscito a preparare i file", "err");
    } finally {
      setBusy(false);
    }
  }

  // Su telefono: apre il foglio di condivisione del sistema con i file già pronti
  async function condividi() {
    if (!consenso) return toast("Conferma l'invio dei file prima di continuare", "err");
    setBusy(true);
    try {
      const files: File[] = [];
      for (const it of supportati) {
        const url = await linkFirmato(it);
        if (!url) throw new Error("file non disponibile");
        const res = await fetch(url);
        if (!res.ok) throw new Error("file non disponibile");
        const blob = await res.blob();
        files.push(new File([blob], it.file_nome, { type: it.mime }));
      }
      if (!navigator.canShare({ files })) {
        return toast("Su questo dispositivo la condivisione non è disponibile: usa Scarica", "err");
      }
      await navigator.share({ files, title: "Materiali per Cav Arena" });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("Condivisione non riuscita", "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card cav-export" aria-labelledby="cav-title">
      <div className="cav-head">
        <span className="cav-badge" aria-hidden="true">🎯</span>
        <div>
          <h3 id="cav-title">{title}</h3>
          <p className="muted small">Metti alla prova le tue competenze con i quiz di Cav Arena, l'app creata per il Cavour.</p>
        </div>
      </div>

      {supportati.length === 0 ? (
        <p className="muted">Nessuno dei file selezionati è compatibile: sono accettati PDF, TXT, Markdown e immagini.</p>
      ) : (
        <ul className="cav-files">
          {supportati.map((i) => <li key={i.id}>{i.titolo}</li>)}
          {esclusi > 0 && (
            <li className="muted small">
              {esclusi} file esclusi: formato non supportato o più di {MAX_FILE} file insieme
            </li>
          )}
        </ul>
      )}

      <ol className="cav-steps">
        <li>I file vengono scaricati sul tuo dispositivo.</li>
        <li>Si apre Cav Arena in una nuova scheda.</li>
        <li>Trascina i file nell'area di caricamento e avvia il quiz.</li>
      </ol>

      <label className="check">
        <input type="checkbox" checked={consenso} onChange={(e) => setConsenso(e.target.checked)} />
        Capisco che i file li carico io su Cav Arena, un'altra app con una sua informativa privacy.
      </label>

      <div className="actions">
        <button className="btn" disabled={disabilitato} onClick={scaricaEApri}>
          {busy ? "Preparo i file…" : "🎯 Scarica e apri Cav Arena"}
        </button>
        {puoCondividere && (
          <button className="pill" disabled={disabilitato} onClick={condividi}>📤 Condividi</button>
        )}
      </div>

      <p className="muted small">
        Cav Materials non invia i file a Cav Arena: li scarichi tu e li carichi nell'app. Usa solo materiali che hai il diritto di condividere.
      </p>
    </section>
  );
}
