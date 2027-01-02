import { keepHere } from './kept';

export interface BoundedOptions<K, V> {
  readonly maxBytes?: number;
  readonly sizeOf?: (value: V, key: K) => number;
  readonly onEvict?: (value: V, key: K) => void;
}

export function putBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number): V {
  if (map.has(key)) map.delete(key);
  map.set(key, keepHere(value));
  while (map.size > limit) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
  return value;
}

export class BoundedMap<K, V> implements ReadonlyMap<K, V> {
  private readonly entriesMap = new Map<K, V>();
  private readonly sizes = new Map<K, number>();
  private usedBytes = 0;

  constructor(
    readonly limit: number,
    private readonly options?: BoundedOptions<K, V>,
  ) {}

  get size(): number { return this.entriesMap.size; }
  get bytes(): number { return this.usedBytes; }
  has(key: K): boolean { return this.entriesMap.has(key); }

  get(key: K): V | undefined {
    if (!this.entriesMap.has(key)) return undefined;
    const value = this.entriesMap.get(key)!;
    this.entriesMap.delete(key);
    this.entriesMap.set(key, value);
    return value;
  }

  peek(key: K): V | undefined { return this.entriesMap.get(key); }

  set(key: K, value: V): this {
    if (this.entriesMap.has(key)) {
      this.usedBytes -= this.sizes.get(key) ?? 0;
      this.sizes.delete(key);
      this.entriesMap.delete(key);
    }
    const entryBytes = this.options?.sizeOf ? this.options.sizeOf(value, key) : 0;
    this.entriesMap.set(key, keepHere(value));
    if (entryBytes) {
      this.sizes.set(key, entryBytes);
      this.usedBytes += entryBytes;
    }
    const maxBytes = this.options?.maxBytes ?? Infinity;
    while (this.entriesMap.size > this.limit || this.usedBytes > maxBytes) {
      const oldest = this.entriesMap.entries().next();
      if (oldest.done) break;
      const [oldKey, oldValue] = oldest.value;
      this.entriesMap.delete(oldKey);
      this.usedBytes -= this.sizes.get(oldKey) ?? 0;
      this.sizes.delete(oldKey);
      this.options?.onEvict?.(oldValue, oldKey);
    }
    return this;
  }

  getOrMake(key: K, make: () => V): V {
    if (this.entriesMap.has(key)) return this.get(key)!;
    const made = make();
    this.set(key, made);
    return made;
  }

  delete(key: K): boolean {
    if (!this.entriesMap.has(key)) return false;
    this.usedBytes -= this.sizes.get(key) ?? 0;
    this.sizes.delete(key);
    return this.entriesMap.delete(key);
  }

  clear(): void {
    this.entriesMap.clear();
    this.sizes.clear();
    this.usedBytes = 0;
  }

  entries() { return this.entriesMap.entries(); }
  keys() { return this.entriesMap.keys(); }
  values() { return this.entriesMap.values(); }
  forEach(callbackfn: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
    this.entriesMap.forEach((value, key) => callbackfn.call(thisArg, value, key, this));
  }
  [Symbol.iterator]() { return this.entriesMap[Symbol.iterator](); }
}
