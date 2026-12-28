// Barra di avanzamento visibile durante una richiesta all'AI (chat, traduzione).
export default function AiBar({ label = "Sto elaborando la risposta…" }: { label?: string }) {
  return <div className="ai-bar" role="progressbar" aria-label={label} aria-valuetext={label}><i /><span>{label}</span></div>;
}
