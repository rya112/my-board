import type { KeyValueStore } from '../src/storage.ts';

/** An in-memory localStorage. */
export function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { readonly map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}
