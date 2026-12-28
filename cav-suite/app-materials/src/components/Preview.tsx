import type { Kind } from "../lib/format";

// Anteprima inline in base al tipo di file. Per i formati senza anteprima resta il pulsante Scarica.
export function Preview({ kind, url, name, text, html }: {
  kind: Kind; url: string; name: string; text: string; html?: string;
}) {
  if (!url) return <div className="card center">Caricamento anteprima…</div>;
  if (html) return <div className="preview doc" dangerouslySetInnerHTML={{ __html: html }} />;
  switch (kind) {
    case "pdf":
      return <iframe className="preview frame" src={url} title={name} />;
    case "image":
      return <img className="preview img" src={url} alt={name} />;
    case "audio":
      return <audio controls src={url} style={{ width: "100%" }} />;
    case "video":
      return <video controls src={url} className="preview" />;
    case "text":
      return (
        <pre className="preview text">
          {text || "Testo non disponibile (file troppo grande o non leggibile in anteprima)."}
        </pre>
      );
    default:
      return (
        <div className="card center">
          Anteprima non disponibile per questo tipo di file. Usa il pulsante Scarica.
        </div>
      );
  }
}
