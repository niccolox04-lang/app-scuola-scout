import { useCallback, useState } from 'react';
import { PRODUCT_BY_ID } from '../data/products';

const KEY = 'cfa-raccolta';

function read(): string[] {
  try {
    const list: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((id): id is string => PRODUCT_BY_ID.has(id as string)) : [];
  } catch {
    return [];
  }
}

/** Preferiti temporanei: durano finché la scheda del browser resta aperta. */
export function useFavorites() {
  const [ids, setIds] = useState(read);
  const toggle = useCallback((id: string) => {
    setIds((current) => {
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      try {
        sessionStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Navigazione privata o spazio esaurito: la raccolta resta solo in memoria.
      }
      return next;
    });
  }, []);
  return [ids, toggle] as const;
}
