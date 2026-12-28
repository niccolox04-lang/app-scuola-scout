import { LocalApi } from "../src/api/localApi";
import { createLocalStore, memoryKeyValue } from "../src/data/store";
import { DEMO } from "../src/data/seed";

export function makeApi(clock = { t: Date.parse("2026-12-06T10:00:00Z") }) {
  const kv = memoryKeyValue();
  const session = memoryKeyValue();
  const api = new LocalApi(createLocalStore(kv, () => clock.t), session, () => clock.t);
  return { api, kv, session, clock };
}

export async function as(api: LocalApi, id: string) { await api.devSignIn(id); return api; }

export const good = {
  title: "Armadietti insufficienti vicino alla palestra",
  description: "Vicino alla palestra gli armadietti non bastano per tutte le classi e le borse restano nei corridoi durante le lezioni.",
  category: "ambienti", sede: "centrale", topic: "Spazi comuni", visibility: "standard" as const,
};

export const goodProposal = {
  title: "Nuovi armadietti per la palestra",
  problem: "Gli armadietti vicino alla palestra non bastano e le borse restano nei corridoi.",
  solution: "Censire gli armadietti, riparare quelli rotti e valutare l'acquisto di altri con l'autorizzazione della scuola.",
  benefits: "Corridoi più liberi e borse più al sicuro.",
  resources: "Eventuali armadietti aggiuntivi.",
  difficulties: "Servono spazio e autorizzazione.",
  kind: "autorizzazione", category: "ambienti", sede: "centrale", topic: "Spazi comuni",
  wantsCollaborators: true, collaboratorSkills: ["Organizzazione"],
};

export { DEMO };
