import { CONFIG } from "../config";
import { createLocalStore, type KeyValue } from "../data/store";
import { CONTRACT_METHODS } from "./contract";
import { LocalApi, type PulseApi } from "./localApi";
import { createSupabaseApi, type SupabaseLikeClient } from "./supabaseApi";

export type { PulseApi };

/**
 * Punto unico in cui scegliere il provider. SupabaseApi dovrà implementare gli stessi metodi di
 * LocalApi chiamando funzioni RPC protette da RLS (vedi supabase/migrations). Non è collegato.
 */
export function createApi(local: KeyValue, session: KeyValue, remote?: { client: SupabaseLikeClient; redirectBase: string }): PulseApi {
  if (CONFIG.dataProvider === "supabase") {
    // Nessun client viene mai creato qui: va fornito da chi collega il servizio, dopo l'autorizzazione.
    if (!remote) throw new Error("Provider Supabase richiesto ma nessun client fornito: nessun accesso remoto in questa fase.");
    return createSupabaseApi(remote.client, remote.redirectBase, CONTRACT_METHODS);
  }
  return new LocalApi(createLocalStore(local), session, Date.now, local);
}
