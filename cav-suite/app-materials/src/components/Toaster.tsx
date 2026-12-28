import { dismiss, useToasts } from "../lib/toast";

// Notifiche non invasive, annunciate agli screen reader
export function Toaster() {
  const items = useToasts();
  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span>{t.text}</span>
          <button className="toast-x" aria-label="Chiudi la notifica" onClick={() => dismiss(t.id)}>✕</button>
        </div>
      ))}
    </div>
  );
}
