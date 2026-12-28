import { useState } from "react";
import { getSupabase, supabaseConfigured } from "./storage/client";
import { LegalLinks } from "./Legal";
import { toast } from "./ui/fx";
import { CONTACT_EMAIL } from "./legal/config";
const box = "rounded-xl p-4 text-sm";
// Diritti GDPR in un clic: esporta tutti i dati, cancella l'account (e a cascata progressi, chat, valutazione), azzera i dati locali.
export default function AccountTools({ signedIn }: { signedIn: boolean }) {
  const [busy, setBusy] = useState(false);
  const exportAll = async () => {
    setBusy(true);
    try { const { data, error } = await (await getSupabase()).rpc("export_my_data"); if (error) throw error;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })); a.download = "cav-classics-miei-dati.json"; a.click(); toast("Dati esportati", "ok");
    } catch { toast("Esportazione non riuscita: riprova.", "err"); }
    setBusy(false);
  };
  const wipeLocal = () => { try { Object.keys(localStorage).filter((k) => k.startsWith("cav")).forEach((k) => localStorage.removeItem(k)); } catch { /* */ } };
  const del = async () => {
    if (prompt("Questa azione è definitiva: elimina account, progressi, chat e valutazione. Scrivi ELIMINA per confermare.") !== "ELIMINA") return;
    setBusy(true);
    try { const sb = await getSupabase(); const { error } = await sb.rpc("elimina_il_mio_account"); if (error) throw error; await fetch("/.netlify/functions/sessione", { method: "DELETE", headers: { Authorization: `Bearer ${(await sb.auth.getSession()).data.session?.access_token ?? ""}` } }).catch(() => undefined); await sb.auth.signOut(); wipeLocal(); location.reload(); }
    catch { toast("Cancellazione non riuscita: scrivi a " + CONTACT_EMAIL, "err"); setBusy(false); }
  };
  return <section className={box} aria-label="Dati e privacy"><h2 className="m-0 text-lg">Dati e privacy</h2>
    <p className="my-2" style={{ color: "var(--muted)" }}>Sei tu a controllare i tuoi dati. Per qualsiasi richiesta: {CONTACT_EMAIL}.</p>
    <div className="flex flex-wrap gap-2">
      {supabaseConfigured && signedIn && <button disabled={busy} onClick={exportAll}>Esporta tutti i miei dati</button>}
      <button disabled={busy} onClick={() => { if (confirm("Cancellare i dati salvati su questo dispositivo?")) { wipeLocal(); location.reload(); } }}>Azzera i dati locali</button>
      {supabaseConfigured && signedIn && <button disabled={busy} onClick={del} style={{ color: "var(--bad, #c0392b)" }}>Elimina il mio account</button>}</div>
    <p className="mb-0 mt-3"><LegalLinks /></p></section>;
}
