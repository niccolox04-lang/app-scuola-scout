import { describe, expect, it } from "vitest";
import { SupabaseApi, type SupabaseLikeClient } from "../src/api/supabaseApi";
import { IMAGE_BUCKET, ImageStore, SIGNED_URL_SECONDS, type StorageLike } from "../src/api/supabaseStorage";

/** Storage con client SIMULATO: nessun caricamento reale, nessun progetto collegato. */
const UID = "00000000-0000-0000-0000-0000000000a1", RID = "00000000-0000-0000-0000-0000000000b1", FILE = "00000000-0000-0000-0000-0000000000c1";
const url = (mime: string, bytes: number[]) => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
const PNG = url("image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3, 4]);

type Err = { message: string; status?: number; code?: string } | null;
function mock(fail: { upload?: Err; sign?: Err; remove?: Err } = {}) {
  const log: unknown[][] = [];
  const storage: StorageLike = {
    from: (bucket) => ({
      upload: async (path, body, opts) => { log.push(["upload", bucket, path, body.length, opts]); return fail.upload ? { data: null, error: fail.upload } : { data: { path }, error: null }; },
      createSignedUrl: async (path, s) => { log.push(["sign", bucket, path, s]); return fail.sign ? { data: null, error: fail.sign } : { data: { signedUrl: `https://esempio.invalid/sign/${path}?token=t` }, error: null }; },
      remove: async (paths) => { log.push(["remove", bucket, paths]); return fail.remove ? { data: null, error: fail.remove } : { data: [], error: null }; },
    }),
  };
  return { storage, log };
}

describe("adattatore Storage", () => {
  it("carica nel bucket privato, nella cartella dell'utente, senza sovrascrivere", async () => {
    const { storage, log } = mock();
    const r = await new ImageStore(storage).upload(UID, PNG, FILE);
    expect(r).toEqual({ path: `${UID}/${FILE}.png`, mime: "image/png", bytes: 16 });
    expect(log[0]).toEqual(["upload", IMAGE_BUCKET, r.path, 16, { contentType: "image/png", upsert: false, cacheControl: "0" }]);
  });
  it("rifiuta tipo falso, formato non ammesso, file troppo grande e percorsi manipolati: nulla viene spedito", async () => {
    const { storage, log } = mock(); const s = new ImageStore(storage);
    for (const bad of [url("image/jpeg", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), url("image/gif", [0x47, 0x49, 0x46, 0x38, 0, 0, 0, 0, 0, 0, 0, 0]), url("image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(500_000).fill(0)]), "https://esempio.invalid/a.png"]) {
      await expect(s.upload(UID, bad, FILE)).rejects.toMatchObject({ code: "invalid" });
    }
    await expect(s.upload("../altro", PNG, FILE)).rejects.toMatchObject({ code: "invalid" });
    expect(log).toEqual([]);
  });
  it("errori del servizio: permesso negato e guasto, senza dettagli interni", async () => {
    await expect(new ImageStore(mock({ upload: { message: "new row violates row-level security", status: 403 } }).storage).upload(UID, PNG, FILE)).rejects.toMatchObject({ code: "forbidden", message: expect.not.stringContaining("row-level") });
    await expect(new ImageStore(mock({ upload: { message: "internal", status: 500 } }).storage).upload(UID, PNG, FILE)).rejects.toMatchObject({ code: "storage" });
  });
  it("URL firmati a scadenza breve; file mancante = nessuna immagine; altri guasti segnalati", async () => {
    const ok = mock();
    expect(await new ImageStore(ok.storage).signedUrl(`${UID}/x.png`)).toContain("token=");
    expect(ok.log[0]).toEqual(["sign", IMAGE_BUCKET, `${UID}/x.png`, SIGNED_URL_SECONDS]);
    expect(SIGNED_URL_SECONDS).toBeLessThanOrEqual(300);
    expect(await new ImageStore(mock({ sign: { message: "Object not found", status: 404 } }).storage).signedUrl("a")).toBeNull();
    await expect(new ImageStore(mock({ sign: { message: "boom", status: 500 } }).storage).signedUrl("a")).rejects.toMatchObject({ code: "storage" });
    expect(await new ImageStore(ok.storage).signedUrl(null)).toBeNull();
  });
  it("rimozione: un file già assente va bene", async () => {
    await new ImageStore(mock({ remove: { message: "not found", status: 404 } }).storage).remove("a");
    await expect(new ImageStore(mock({ remove: { message: "boom", status: 500 } }).storage).remove("a")).rejects.toMatchObject({ code: "storage" });
  });
});

const report = (imagePath: string | null) => ({ id: RID, title: "t", status: "in_revisione", visibility: "standard", history: [], imagePath, image: null });
function client(opts: { storage?: StorageLike; attachError?: boolean } = {}) {
  const calls: string[] = [];
  const c = {
    storage: opts.storage,
    rpc: async (fn: string) => {
      calls.push(fn);
      if (fn === "create_report") return { data: RID, error: null };
      if (fn === "attach_report_image") return opts.attachError ? { data: null, error: { message: "segnalazione non idonea", code: "42501" } } : { data: null, error: null };
      if (fn === "get_report") return { data: report(`${UID}/x.png`), error: null };
      return { data: null, error: null };
    },
    auth: { getUser: async () => ({ data: { user: { id: UID } }, error: null }) },
  } as unknown as SupabaseLikeClient;
  return { c, calls };
}
const input = { title: "Titolo", description: "d".repeat(40), category: "ambienti", sede: "centrale", topic: "Aule", visibility: "standard" as const, image: PNG };

describe("immagini nelle segnalazioni (adattatore, client simulato)", () => {
  it("crea, carica, associa e restituisce la segnalazione con URL firmato (mai il percorso)", async () => {
    const m = mock(); const { c, calls } = client({ storage: m.storage });
    const r = await new SupabaseApi(c, "x").createReport(input);
    expect(calls).toEqual(["create_report", "attach_report_image", "get_report"]);
    expect(r.image).toContain("https://esempio.invalid/sign/");
    expect(r).not.toHaveProperty("imagePath");
  });
  it("se l'associazione fallisce il file caricato viene rimosso e l'utente è avvisato", async () => {
    const m = mock(); const { c } = client({ storage: m.storage, attachError: true });
    await expect(new SupabaseApi(c, "x").createReport(input)).rejects.toMatchObject({ code: "storage", message: expect.stringContaining("immagine non è stata caricata") });
    expect(m.log.map((l) => l[0])).toEqual(["upload", "remove"]);
  });
  it("senza Storage configurato, o con immagine non valida, la segnalazione NON viene creata a metà", async () => {
    const a = client(); await expect(new SupabaseApi(a.c, "x").createReport(input)).rejects.toMatchObject({ code: "storage" });
    const b = client({ storage: mock().storage }); await expect(new SupabaseApi(b.c, "x").createReport({ ...input, image: "data:image/png;base64,AAAA" })).rejects.toMatchObject({ code: "invalid" });
    expect([...a.calls, ...b.calls]).toEqual([]);
  });
  it("il ritiro rimuove anche il file", async () => {
    const m = mock(); const { c, calls } = client({ storage: m.storage });
    await new SupabaseApi(c, "x").withdrawReport(RID);
    expect(calls).toEqual(["get_report", "withdraw_report"]);
    expect(m.log).toEqual([["remove", IMAGE_BUCKET, [`${UID}/x.png`]]]);
  });
});
