import { useEffect, useState } from "react";
import { supabase, HUB_URL } from "../lib/supabase";
import type { Profile } from "../lib/types";
import { deleteAccount, exportData, getProfile } from "../lib/api";

type Stats = { materiali: number; nascosti: number; segnalazioni_aperte: number; download_totali: number };

export function Account() {
  const [uid, setUid] = useState("");
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [nome, setNome] = useState("");
  const [cognome, setCognome] = useState("");
  const [segnalazioni, setSegnalazioni] = useState<any[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUid(user.id);
      setEmail(user.email ?? "");
      const p = await getProfile(user.id);
      setProfile(p);
      setNome(p?.nome ?? "");
      setCognome(p?.cognome ?? "");
      const rep = await supabase
        .from("materiali_segnalazioni")
        .select("id,motivo,created_at,materiale_id,materiali_materiali(titolo,nascosto)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      setSegnalazioni(rep.data ?? []);
      if (p?.ruolo === "admin") {
        const s = await supabase.rpc("materiali_statistiche");
        setStats((s.data as Stats) ?? null);
      }
    })();
  }, []);

  async function saveProfile() {
    const { error } = await supabase.from("mio_profilo").update({ nome: nome.trim(), cognome: cognome.trim() }).eq("id", uid);
    setMsg(error ? "Modifica non salvata: controlla i dati" : "Profilo aggiornato");
  }

  async function downloadData() {
    try {
      const blob = await exportData(uid);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "cav-materials-dati.json";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function removeAccount() {
    if (!confirm("Eliminare definitivamente account, materiali, commenti e file? L'operazione non si annulla.")) return;
    try {
      await deleteAccount();
      location.replace(HUB_URL);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function logout() {
    await fetch("/.netlify/functions/sessione", { method: "DELETE", headers: { Authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token ?? ""}` } }).catch(() => undefined);
    await supabase.auth.signOut({ scope: "local" });
    location.replace(HUB_URL);
  }

  async function hideMaterial(materialeId: string, reportId: string) {
    const { error } = await supabase.from("materiali_materiali").update({ nascosto: true }).eq("id", materialeId);
    if (!error) {
      await supabase.from("materiali_segnalazioni").update({ stato: "chiusa" }).eq("id", reportId);
      setSegnalazioni((s) => s.filter((r) => r.id !== reportId));
      setMsg("Materiale nascosto");
    } else setMsg("Non puoi nascondere questo materiale");
  }

  return (
    <>
      <section className="card">
        <h2>Il tuo profilo</h2>
        <p className="muted small" style={{ margin: 0 }}>{email} · sezione {profile?.sezione ?? "—"} · ruolo {profile?.ruolo ?? "studente"}</p>
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} /></label>
        <label>Cognome<input value={cognome} onChange={(e) => setCognome(e.target.value)} maxLength={80} /></label>
        <div className="actions">
          <button className="btn" onClick={saveProfile}>Salva</button>
        </div>
        <p className="muted small">Per cambiare sezione o password usa il sito principale CAV.</p>
      </section>

      {stats && (
        <section className="card">
          <h3>Statistiche (admin)</h3>
          <div className="stats-grid">
            {([["Materiali", stats.materiali], ["Nascosti", stats.nascosti], ["Segnalazioni", stats.segnalazioni_aperte], ["Download", stats.download_totali]] as [string, number][]).map(([l, v]) => (
              <div key={l} className="stat"><strong>{v}</strong><span>{l}</span></div>
            ))}
          </div>
        </section>
      )}

      {segnalazioni.length > 0 && (
        <section className="card">
          <h3>Le tue segnalazioni</h3>
          {segnalazioni.map((r) => (
            <div key={r.id} className="row" style={{ justifyContent: "space-between" }}>
              <p style={{ margin: 0 }}>
                <a href={`#/material/${r.materiale_id}`}>{r.materiali_materiali?.titolo ?? "Materiale"}</a>
                <span className="muted small"> · {r.motivo}</span>
              </p>
              {!r.materiali_materiali?.nascosto && (
                <button className="pill" onClick={() => hideMaterial(r.materiale_id, r.id)}>🚫 Nascondi</button>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="card">
        <h3>I tuoi dati</h3>
        <p className="muted small" style={{ margin: 0 }}>Scarica una copia di tutti i tuoi dati in formato JSON.</p>
        <button className="pill" style={{ alignSelf: "flex-start" }} onClick={downloadData}>⬇️ Scarica i miei dati</button>
      </section>

      <section className="card">
        <h3>Zona pericolosa</h3>
        <p className="muted small" style={{ margin: 0 }}>Eliminare l'account cancella anche tutti i tuoi materiali e i file collegati.</p>
        <button className="pill" style={{ alignSelf: "flex-start" }} onClick={removeAccount}>🗑 Elimina il mio account</button>
      </section>

      <div className="actions">
        <button className="btn btn-ghost" onClick={logout}>Esci</button>
      </div>
      {msg && <p className="notice">{msg}</p>}
    </>
  );
}
