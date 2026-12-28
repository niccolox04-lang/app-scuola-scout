import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { Material, Profile } from "../lib/types";
import { KIND_LABEL, MATERIE, fmtBytes, fmtDate, kindOf, type Kind } from "../lib/format";
import { getProfile } from "../lib/api";
import { FILTRI_VUOTI, conteggi, filtra, filtriAttivi, type Filtri, type Ordine, type Scope } from "../lib/filtri";

const SCOPES: [Scope, string][] = [
  ["tutti", "Tutti"],
  ["sezione", "Mia sezione"],
  ["istituto", "Istituto"],
  ["miei", "Miei"],
  ["preferiti", "Preferiti"],
];
const PERIODI: [string, string][] = [["", "Sempre"], ["7", "Ultimi 7 giorni"], ["30", "Ultimi 30 giorni"], ["365", "Ultimo anno"]];
const KIND_ICON: Record<Kind, string> = { pdf: "📕", image: "🖼️", text: "📝", audio: "🎧", video: "🎬", office: "📄", archive: "🗜️", other: "📎" };

const LAST_VISIT = "cm_last_visit";

export function Library({ onlyFavorites = false }: { onlyFavorites?: boolean }) {
  const [since] = useState(() => Number(localStorage.getItem(LAST_VISIT) || 0));
  const [items, setItems] = useState<Material[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [uid, setUid] = useState("");
  // I filtri restano finche' la scheda e' aperta: aprendo un materiale e tornando indietro non si ricomincia da capo
  const CHIAVE = onlyFavorites ? "cav-mat-filtri-pref" : "cav-mat-filtri";
  const salvati = useMemo(() => { try { return JSON.parse(sessionStorage.getItem(CHIAVE) || "null") as { f?: Filtri; sort?: Ordine } | null; } catch { return null; } }, [CHIAVE]);
  const [f, setF] = useState<Filtri>({ ...FILTRI_VUOTI, scope: onlyFavorites ? "preferiti" : "tutti", ...(salvati?.f ?? {}) });
  const [sort, setSort] = useState<Ordine>(salvati?.sort ?? "recenti");
  useEffect(() => { try { sessionStorage.setItem(CHIAVE, JSON.stringify({ f, sort })); } catch { /* spazio non disponibile: si perde solo la memoria dei filtri */ } }, [CHIAVE, f, sort]);
  const [pannello, setPannello] = useState(() => window.innerWidth >= 900);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const set = (p: Partial<Filtri>) => setF((x) => ({ ...x, ...p }));
  const azzera = () => setF((x) => ({ ...FILTRI_VUOTI, scope: x.scope }));

  // Ricorda l'ultima visita per evidenziare i materiali nuovi
  useEffect(() => () => localStorage.setItem(LAST_VISIT, String(Date.now())), []);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUid(user.id);
      setProfile(await getProfile(user.id));
      // Si leggono tutti i materiali visibili (a blocchi da 500): filtri e conteggi devono valere sull'insieme intero, non sugli ultimi 500
      const leggi = async () => {
        const tutti = new Map<string, Material>(); let errore = ""; // per id: se tra una pagina e l'altra arriva un nuovo materiale, nessun doppione
        let completo = true;
        for (let da = 0; da < 5000; da += 500) {
          const r = await supabase.from("materiali_vista").select("*").order("created_at", { ascending: false }).order("id").range(da, da + 499);
          if (r.error) { errore = r.error.message; break; }
          for (const m of (r.data ?? []) as Material[]) tutti.set(m.id, m);
          if ((r.data ?? []).length < 500) break;
          if (da + 500 >= 5000) { // pagina piena e ultima: serve una sola riga in più per sapere se ce ne sono davvero altre
            const extra = await supabase.from("materiali_vista").select("id").order("created_at", { ascending: false }).order("id").range(5000, 5000);
            completo = !extra.error && (extra.data ?? []).length === 0;
          }
        }
        return { data: [...tutti.values()], error: errore ? { message: errore } : null, completo };
      };
      const [mats, favs] = await Promise.all([
        leggi(),
        supabase.from("materiali_preferiti").select("materiale_id").eq("user_id", user.id),
      ]);
      // Solo gli autori che compaiono davvero, a gruppi: una select senza filtro si fermerebbe al limite righe di PostgREST (1000)
      const ownerIds = [...new Set(((mats.data ?? []) as Material[]).map((m) => m.owner_id).filter(Boolean))];
      const pubRows: any[] = [];
      for (let i = 0; i < ownerIds.length; i += 150) {
        const r = await supabase.from("materiali_profili_pubblici").select("id,nome,cognome_iniziale,sezione").in("id", ownerIds.slice(i, i + 150));
        pubRows.push(...(r.data ?? []));
      }
      const pubs = { data: pubRows };
      if (mats.error) setErr("Non riesco a leggere tutti i materiali: " + mats.error.message + ". Quelli mostrati potrebbero essere incompleti.");
      else if (!mats.completo) setErr("La biblioteca contiene più di 5000 materiali: ti mostro i più recenti. Usa la ricerca o i filtri per trovare gli altri.");
      setItems((mats.data ?? []) as Material[]);
      setFavIds(new Set((favs.data ?? []).map((x: any) => x.materiale_id)));
      setNames(Object.fromEntries((pubs.data ?? []).map((p: any) => [p.id, `${p.nome} ${p.cognome_iniziale}`])));
      setLoading(false);
    })();
  }, []);

  const adesso = useMemo(() => Date.now(), [items]);
  const ctx = useMemo(() => ({ uid, favIds, adesso, sezione: profile?.sezione ?? null }), [uid, favIds, adesso, profile]);
  const nuovi = items.filter((m) => m.owner_id !== uid && Date.parse(m.created_at) > since).length;
  const visible = useMemo(() => filtra(items, f, ctx, sort), [items, f, ctx, sort]);

  // Conteggi: ogni faccetta tiene conto di tutti gli altri filtri
  const cMat = useMemo(() => conteggi(items, f, ctx, "materia"), [items, f, ctx]);
  const cTipo = useMemo(() => conteggi(items, f, ctx, "tipo"), [items, f, ctx]);
  const cSez = useMemo(() => conteggi(items, f, ctx, "sezione"), [items, f, ctx]);
  const cArg = useMemo(() => conteggi(items, f, ctx, "argomento"), [items, f, ctx]);
  const materieUsate = useMemo(() => {
    const usate = new Set(items.map((m) => m.materia));
    if (f.materia) usate.add(f.materia);
    const ordine = (m: string) => { const i = MATERIE.indexOf(m); return i < 0 ? 999 : i; };
    return [...usate].sort((a, b) => ordine(a) - ordine(b) || a.localeCompare(b));
  }, [items, f.materia]);
  const sezioni = useMemo(() => [...new Set([...items.map((m) => m.sezione).filter(Boolean) as string[], ...(f.sezione ? [f.sezione] : [])])].sort(), [items, f.sezione]);
  const argomenti = useMemo(() => {
    const l = [...cArg.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40).map(([k]) => k);
    return f.argomento && !l.includes(f.argomento) ? [f.argomento, ...l] : l;
  }, [cArg, f.argomento]);
  const nAttivi = filtriAttivi(f);
  const nExtra = (["tipo", "sezione", "argomento", "periodo"] as const).filter((k) => f[k]).length;
  const totaleScope = useMemo(() => [...cMat.values()].reduce((a, b) => a + b, 0), [cMat]);

  return (
    <>
      <section className="lib-hero cav-enter">
        <div className="lib-hero-top">
          <div>
            <h2 className="title-grad small-title">{onlyFavorites ? "Preferiti" : "Biblioteca"}</h2>
            <p className="lib-hello">{profile ? `Ciao ${profile.nome}${profile.sezione ? ` · sezione ${profile.sezione}` : ""}. ` : ""}Appunti, schemi e verifiche condivisi dagli studenti del Cavour.</p>
          </div>
          <div className="lib-actions">
            <a className="btn btn-sm" href="#/upload">⬆️ Carica</a>
          </div>
        </div>
        <div className="searchbox">
          <span aria-hidden="true" className="searchbox-i">🔎</span>
          <input type="search" inputMode="search" enterKeyHint="search" placeholder="Cerca appunti, argomenti…" value={f.q} onChange={(e) => set({ q: e.target.value })} aria-label="Cerca nei materiali" />
          {f.q && <button type="button" className="searchbox-x" onClick={() => set({ q: "" })} aria-label="Cancella la ricerca">✕</button>}
        </div>
      </section>

      {nuovi > 0 && !onlyFavorites && <p className="badge-new cav-enter">🆕 {nuovi} materiali nuovi dall'ultima visita</p>}

      <div className="controlli">
      {!onlyFavorites && (
        <div className="scopes cav-enter" role="group" aria-label="Quali materiali">
          {SCOPES.map(([k, l]) => (
            <button type="button" key={k} className={`pill ${f.scope === k ? "pill-on" : ""}`} aria-pressed={f.scope === k} onClick={() => set({ scope: k })}>{l}</button>
          ))}
        </div>
      )}

      <div className="materie cav-enter" role="group" aria-label="Materia">
        <button type="button" className={`mat-chip ${f.materia === "" ? "on" : ""}`} aria-pressed={f.materia === ""} onClick={() => set({ materia: "" })}>Tutte <b>{totaleScope}</b></button>
        {materieUsate.map((m) => (
          <button type="button" key={m} className={`mat-chip ${f.materia === m ? "on" : ""} ${!cMat.get(m) && f.materia !== m ? "zero" : ""}`} aria-pressed={f.materia === m} onClick={() => set({ materia: f.materia === m ? "" : m })}>
            {m} <b>{cMat.get(m) ?? 0}</b>
          </button>
        ))}
      </div>

      <div className="filtri-bar cav-enter">
        <button type="button" className={`pill ${pannello ? "pill-on" : ""}`} aria-expanded={pannello} aria-controls="pannello-filtri" onClick={() => setPannello(!pannello)}>
          ⚙️ Filtri{nExtra ? ` (${nExtra})` : ""}
        </button>
        <label className="sort">
          <span className="sr-only">Ordina per</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Ordine)}>
            <option value="recenti">Più recenti</option>
            <option value="voto">Voto migliore</option>
            <option value="download">Più scaricati</option>
          </select>
        </label>
      </div>
      </div>

      {pannello && (
        <div id="pannello-filtri" className="card filtri cav-enter">
          <label>Tipo di file
            <select value={f.tipo} onChange={(e) => set({ tipo: e.target.value as "" | Kind })}>
              <option value="">Tutti i tipi</option>
              {(Object.keys(KIND_LABEL) as Kind[]).filter((k) => cTipo.get(k) || f.tipo === k).map((k) => <option key={k} value={k}>{KIND_LABEL[k]} ({cTipo.get(k) ?? 0})</option>)}
            </select>
          </label>
          {sezioni.length > 0 && (
            <label>Sezione
              <select value={f.sezione} onChange={(e) => set({ sezione: e.target.value })}>
                <option value="">Tutte le sezioni</option>
                {sezioni.map((s) => <option key={s} value={s}>{s} ({cSez.get(s) ?? 0})</option>)}
              </select>
            </label>
          )}
          {argomenti.length > 0 && (
            <label>Argomento
              <select value={f.argomento} onChange={(e) => set({ argomento: e.target.value })}>
                <option value="">Tutti gli argomenti</option>
                {argomenti.map((a) => <option key={a} value={a}>{a} ({cArg.get(a) ?? 0})</option>)}
              </select>
            </label>
          )}
          <label>Caricati
            <select value={f.periodo} onChange={(e) => set({ periodo: e.target.value as Filtri["periodo"] })}>
              {PERIODI.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      )}

      {nAttivi > 0 && (
        <div className="attivi cav-enter" aria-label="Filtri attivi">
          {f.materia && <button type="button" className="chip-x" onClick={() => set({ materia: "" })}>Materia: {f.materia} ✕</button>}
          {f.tipo && <button type="button" className="chip-x" onClick={() => set({ tipo: "" })}>Tipo: {KIND_LABEL[f.tipo]} ✕</button>}
          {f.sezione && <button type="button" className="chip-x" onClick={() => set({ sezione: "" })}>Sezione {f.sezione} ✕</button>}
          {f.argomento && <button type="button" className="chip-x" onClick={() => set({ argomento: "" })}>Argomento: {f.argomento} ✕</button>}
          {f.periodo && <button type="button" className="chip-x" onClick={() => set({ periodo: "" })}>{PERIODI.find((p) => p[0] === f.periodo)?.[1]} ✕</button>}
          {f.q.trim() && <button type="button" className="chip-x" onClick={() => set({ q: "" })}>“{f.q.trim()}” ✕</button>}
          <button type="button" className="linklike" onClick={azzera}>Azzera filtri</button>
        </div>
      )}

      {!loading && !err && <p className="risultati" role="status" aria-live="polite">{visible.length === 1 ? "1 materiale" : `${visible.length} materiali`}{f.materia ? ` di ${f.materia}` : ""}</p>}

      {loading ? (
        <div className="mat-grid" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 96 }} />)}</div>
      ) : err ? (
        <div className="card vuoto cav-enter" role="alert">
          <span className="vuoto-icona" aria-hidden="true">⚠️</span>
          <h3>Non riesco a caricare i materiali</h3>
          <p className="muted">Controlla la connessione e riprova.</p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>Riprova</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="card vuoto cav-enter">
          <span className="vuoto-icona" aria-hidden="true">🗂️</span>
          <h3>{items.length === 0 ? "Ancora nessun materiale" : "Nessun risultato"}</h3>
          <p className="muted">{items.length === 0 ? "Sii il primo a caricare un appunto per la tua classe." : nAttivi ? "Nessun materiale soddisfa insieme tutti i filtri scelti." : "In questo ambito non c'è ancora nulla."}</p>
          {nAttivi > 0 && <button type="button" className="btn btn-sm" onClick={azzera}>Azzera i filtri</button>}
          <a className={nAttivi > 0 ? "btn btn-sm btn-ghost" : "btn"} href="#/upload">Carica un materiale</a>
        </div>
      ) : (
        <ul className="mat-grid">
          {visible.map((m, i) => {
            const k = kindOf(m.mime, m.file_nome);
            return (
              <li key={m.id} style={{ ["--i" as any]: Math.min(i, 12) }}>
                <a className="mat-card" href={`#/material/${m.id}`}>
                  <span className={`mat-ico k-${k}`} aria-hidden="true">{KIND_ICON[k]}</span>
                  <span className="mat-body">
                    <span className="mat-top">
                      {m.owner_id !== uid && Date.parse(m.created_at) > since && <span className="chip chip-new" aria-label="Nuovo">NUOVO</span>}
                      <h3>{m.titolo}</h3>
                      {m.in_evidenza && <span title="In evidenza" role="img" aria-label="In evidenza">📌</span>}
                      {favIds.has(m.id) && <span title="Preferito" role="img" aria-label="Preferito">⭐</span>}
                    </span>
                    <span className="pills-sm">
                      <span className="chip chip-materia">{m.materia}</span>
                      <span className="chip">{KIND_LABEL[k]}</span>
                      <span className="chip">{m.visibilita === "istituto" ? "Istituto" : `Sez. ${m.sezione}`}</span>
                      {m.nascosto && <span className="chip chip-warn">Nascosto</span>}
                    </span>
                    {m.tag?.length > 0 && <span className="mat-tags">{m.tag.slice(0, 3).map((t) => `#${t}`).join(" ")}</span>}
                    <span className="mat-meta">{names[m.owner_id] ?? "—"} · {fmtDate(m.created_at)} · {fmtBytes(m.dimensione)}</span>
                    <span className="mat-meta">★ {m.voto_medio || "–"} · ⬇ {m.download_count} · 💬 {m.commenti_count}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
