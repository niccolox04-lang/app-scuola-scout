import { createContext, useContext, useEffect } from 'react';
import type { Me } from './tipi.ts';

export type Signal = { event: string; payload: { game?: string; live?: boolean } };
export interface App {
  me: Me; refresh: () => Promise<void>; toast: (t: string, kind?: 'ok' | 'err' | 'xp') => void; fail: (e: unknown) => void;
  listen: (f: (s: Signal) => void) => () => void; signOut: () => Promise<void>; badge: (codes: string[]) => void;
}
export const AppCtx = createContext<App | null>(null);
export const useApp = () => useContext(AppCtx)!;
export function useSignal(f: (s: Signal) => void) {
  const { listen } = useApp();
  useEffect(() => listen(f), [listen, f]);
}
