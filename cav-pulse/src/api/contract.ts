import { LocalApi } from "./localApi";

const INTERNAL = new Set(["constructor", "ctx", "write", "read", "aWrite", "device", "openSession", "sid", "uid", "sessionAal"]);
/** Elenco dei metodi del contratto PulseApi, letto dall'implementazione di riferimento (LocalApi). */
export const CONTRACT_METHODS: string[] = Object.getOwnPropertyNames(LocalApi.prototype).filter((n) => !INTERNAL.has(n) && typeof (LocalApi.prototype as unknown as Record<string, unknown>)[n] === "function")
  .concat(["demoEmailOf"]);
