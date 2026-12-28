import { blockingMessage, inspectText } from "./contentSafety";
import { invalid } from "./errors";
import { TOPICS } from "./labels";
import { CATEGORIES, SEDI, type Category, type ProposalKind, type Sede, type Visibility } from "./types";

/** Rimuove caratteri di controllo, invisibili e di inversione del testo; normalizza gli spazi. */
export function cleanText(input: unknown, multiline = false): string {
  if (typeof input !== "string") return "";
  let s = input.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g, "");
  s = multiline ? s.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  return s.trim();
}

export function oneOf<T extends string>(value: unknown, list: readonly T[], field: string): T {
  if (typeof value === "string" && (list as readonly string[]).includes(value)) return value as T;
  throw invalid("Controlla i campi evidenziati.", { [field]: "Scegli un valore dall'elenco." });
}

interface TextRule { label: string; min: number; max: number; multiline?: boolean; optional?: boolean }

export function validateTexts<K extends string>(
  input: Record<K, unknown>,
  rules: Record<K, TextRule>,
  visibility: Visibility = "standard",
): { values: Record<K, string>; flags: string[] } {
  const values = {} as Record<K, string>;
  const errors: Record<string, string> = {};
  const flags = new Set<string>();
  for (const key of Object.keys(rules) as K[]) {
    const r = rules[key];
    const v = cleanText(input[key], r.multiline);
    values[key] = v;
    if (!v && r.optional) continue;
    if (v.length < r.min) errors[key] = `${r.label}: almeno ${r.min} caratteri.`;
    else if (v.length > r.max) errors[key] = `${r.label}: al massimo ${r.max} caratteri.`;
    else if (/(.)\1{11,}/.test(v)) errors[key] = `${r.label}: evita caratteri ripetuti.`;
    else {
      const found = inspectText(v, visibility);
      const msg = blockingMessage(found, visibility);
      if (msg) errors[key] = msg;
      found.forEach((f) => f.severity === "avviso" && flags.add(f.label));
    }
  }
  if (Object.keys(errors).length) throw invalid("Controlla i campi evidenziati.", errors);
  return { values, flags: [...flags] };
}

export function validateClassification(input: { category: unknown; sede: unknown; topic: unknown }): { category: Category; sede: Sede; topic: string } {
  const category = oneOf(input.category, CATEGORIES, "category");
  const sede = oneOf(input.sede, SEDI, "sede");
  const topic = oneOf(input.topic, TOPICS[category], "topic");
  return { category, sede, topic };
}

export const PROPOSAL_KINDS: readonly ProposalKind[] = ["individuale", "collettiva", "autorizzazione"];

export const REPORT_RULES = {
  title: { label: "Titolo", min: 8, max: 90 },
  description: { label: "Descrizione", min: 30, max: 1500, multiline: true },
} as const;

export const PROPOSAL_RULES = {
  title: { label: "Titolo", min: 8, max: 90 },
  problem: { label: "Problema affrontato", min: 30, max: 1000, multiline: true },
  solution: { label: "Soluzione suggerita", min: 30, max: 1500, multiline: true },
  benefits: { label: "Benefici attesi", min: 15, max: 800, multiline: true },
  resources: { label: "Risorse necessarie", min: 3, max: 600, multiline: true, optional: true },
  difficulties: { label: "Difficoltà di realizzazione", min: 10, max: 600, multiline: true },
} as const;

export const REASON_RULE = { label: "Motivazione", min: 10, max: 500, multiline: true } as const;

export function validateReason(reason: unknown): string {
  return validateTexts({ reason }, { reason: REASON_RULE }).values.reason;
}
