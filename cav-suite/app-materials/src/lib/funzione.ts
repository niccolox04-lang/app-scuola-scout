// Chiamata alla Edge Function di Materials. Nessun import dell'ambiente: si prova con una rete simulata.
// Un solo tentativo, nessuna strada alternativa: l'errore del server arriva all'utente.
export async function chiamaFunzione<T>(url: string, token: string, apikey: string, corpo: FormData | string, rete: typeof fetch = fetch): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, apikey };
  if (typeof corpo === "string") headers["Content-Type"] = "application/json"; // per FormData lo imposta il browser (boundary)
  let res: Response;
  try { res = await rete(url, { method: "POST", headers, body: corpo }); }
  catch { throw new Error("Connessione non riuscita: controlla la rete e riprova."); }
  const j = (await res.json().catch(() => null)) as (T & { messaggio?: string }) | null;
  if (!res.ok || !j) throw new Error(j?.messaggio ?? `Operazione non riuscita (errore ${res.status}).`);
  return j;
}
