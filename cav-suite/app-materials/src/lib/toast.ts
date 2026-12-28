import { useSyncExternalStore } from "react";

export type ToastKind = "ok" | "err" | "info";
type Item = { id: number; text: string; kind: ToastKind };

let items: Item[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function dismiss(id: number) {
  items = items.filter((i) => i.id !== id);
  emit();
}

export function toast(text: string, kind: ToastKind = "info") {
  const id = ++seq;
  items = [...items.slice(-3), { id, text, kind }];
  emit();
  window.setTimeout(() => dismiss(id), kind === "err" ? 6000 : 4000);
}

export function useToasts(): Item[] {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => items,
    () => items
  );
}
