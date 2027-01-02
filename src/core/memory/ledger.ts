interface Entry { readonly owner: string; readonly bytes: number; drop(): void }

// source: OURS, a page and its workers share 4 GB of objects in V8 (its pointer cage); eight threads with some 200 MB of code and work each leave this for what their makers keep
export const LEDGER_BYTES = 128e6;

export class Ledger {
  private readonly entries = new Set<Entry>();
  private sum = 0;
  constructor(readonly limitBytes = LEDGER_BYTES) {}

  get bytes() { return this.sum; }
  byOwner(): Record<string, number> {
    const held: Record<string, number> = {};
    for (const { owner, bytes } of this.entries) held[owner] = (held[owner] ?? 0) + bytes;
    return held;
  }

  map<K, V>(owner: string, bytesOf: (value: V) => number) {
    const rows = new Map<K, { value: V; entry: Entry }>();
    const drop = (key: K) => {
      const row = rows.get(key);
      if (!row) return;
      rows.delete(key);
      this.entries.delete(row.entry);
      this.sum -= row.entry.bytes;
    };
    return {
      has: (key: K) => rows.has(key),
      delete: drop,
      get: (key: K): V | undefined => {
        const row = rows.get(key);
        if (!row) return undefined;
        this.entries.delete(row.entry);
        this.entries.add(row.entry);
        return row.value;
      },
      set: (key: K, value: V): V => {
        drop(key);
        const entry = { owner, bytes: bytesOf(value), drop: () => drop(key) };
        rows.set(key, { value, entry });
        this.entries.add(entry);
        this.sum += entry.bytes;
        for (const oldest of this.entries) {
          if (this.sum <= this.limitBytes || oldest === entry) break;
          oldest.drop();
        }
        return value;
      },
    };
  }
}

export const ledger = new Ledger();
