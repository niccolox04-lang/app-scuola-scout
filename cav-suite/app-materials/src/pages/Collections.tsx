import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { KIND_LABEL, kindOf } from "../lib/format";
import { CavArenaExport } from "../components/CavArenaExport";

type Raccolta = { id: string; nome: string; raccolta_materiali: { materiale_id: string }[] };
type Item = {
  materiale_id: string;
  materiali_materiali: { id: string; titolo: string; mime: string; file_nome: string; visibilita: string; sezione: string | null } | null;
};

export function Collections({ id }: { id?: string }) {
  return id ? <Detail id={id} /> : <List />;
}

function List() {
  const [items, setItems] = useState<Raccolta[]>([]);
  const [nome, setNome] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    const { data, error } = await supabase
      .from("materiali_raccolte")
      .select("id,nome,raccolta_materiali(materiale_id)")
      .order("nome");
    if (error) setErr(error.message);
    setItems((data ?? []) as Raccolta[]);
  }
  useEffect(() => { load(); }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !nome.trim()) return;
    const { error } = await supabase.from("materiali_raccolte").insert({ owner_id: user.id, nome: nome.trim() });
    if (error) return setErr(error.message);
    setNome("");
    load();
  }

  async function remove(rid: string) {
    if (!confirm("Eliminare la raccolta? I materiali restano disponibili.")) return;
    await supabase.from("materiali_raccolte").delete().eq("id", rid);
    load();
  }

  return (
    <>
      <h2 className="title-grad small-title">Raccolte</h2>
      <p className="muted small">Cartelle personali per organizzare i materiali che ti servono. Solo tu le vedi.</p>

      <form onSubmit={create} style={{ display: "flex", gap: 8 }}>
        <input placeholder="Nome della raccolta, es. Verifica di Latino" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
        <button className="btn btn-sm">Crea</button>
      </form>

      {err && <p className="err">{err}</p>}

      {items.length === 0 ? (
        <p className="card center">Nessuna raccolta ancora.</p>
      ) : (
        <ul className="list">
          {items.map((r) => (
            <li key={r.id} className="card" style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <a href={`#/raccolta/${r.id}`}><strong>{r.nome}</strong> <span className="muted small">· {r.raccolta_materiali.length} materiali</span></a>
              <button className="pill" onClick={() => remove(r.id)}>✕</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Detail({ id }: { id: string }) {
  const [nome, setNome] = useState("");
  const [items, setItems] = useState<Item[]>([]);

  async function load() {
    const r = await supabase.from("materiali_raccolte").select("nome").eq("id", id).maybeSingle();
    setNome(r.data?.nome ?? "");
    const { data } = await supabase
      .from("materiali_raccolta_contenuti")
      .select("materiale_id, materiali_materiali(id,titolo,mime,file_nome,file_path,dimensione,visibilita,sezione)")
      .eq("raccolta_id", id)
      .order("added_at", { ascending: false });
    setItems((data ?? []) as unknown as Item[]);
  }
  useEffect(() => { load(); }, [id]);

  async function removeItem(mid: string) {
    await supabase.from("materiali_raccolta_contenuti").delete().eq("raccolta_id", id).eq("materiale_id", mid);
    load();
  }

  return (
    <>
      <a href="#/raccolte" className="back">← Raccolte</a>
      <h2 className="title-grad small-title">{nome || "Raccolta"}</h2>
      {items.length === 0 && <p className="card center">Vuota. Aggiungi materiali dalla loro pagina.</p>}
      {items.length > 0 && (
        <CavArenaExport
          title="Verifica la raccolta su Cav Arena"
          items={items.flatMap((it) => (it.materiali_materiali ? [it.materiali_materiali as any] : []))}
        />
      )}
      <ul className="list">
        {items.map((it) => it.materiali_materiali && (
          <li key={it.materiale_id} className="card" style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <a href={`#/material/${it.materiali_materiali.id}`}>
              <strong>{it.materiali_materiali.titolo}</strong>
              <span className="muted small"> · {KIND_LABEL[kindOf(it.materiali_materiali.mime, it.materiali_materiali.file_nome)]}</span>
            </a>
            <button className="pill" onClick={() => removeItem(it.materiale_id)}>Rimuovi</button>
          </li>
        ))}
      </ul>
    </>
  );
}
