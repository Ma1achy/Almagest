// The catalogue behind workers. `pool.look(cone)` splits a search between them and joins the
// parts; the answer is the same to the last bit for any number of workers.
//
//   const sky = new Pool(4, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
import { pickRows, addressRow, type Options } from './catalogue';
import { ENTRY_BYTES, type Address, type Catalogue, type Clock, type Cone, type FarEntries, type Place } from './interface';

/** What pool and worker say to each other. */
export interface Call { id: number; method: string; args: unknown[] }
export interface Reply { id: number; value?: unknown; error?: string }
/** What a pool needs of a worker: a browser's Worker has it. */
export interface Post { postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: { data: Reply }) => void) | null; terminate?(): void }

/** Joins answers of parts: brightest first, ties by name, as one worker would. `low`: rank rises with faintness. */
export function join(parts: FarEntries[], low: boolean): FarEntries {
  if (parts.length === 1) return parts[0]!;
  const n = parts.reduce((s, p) => s + p.count, 0), all = { count: n, missing: parts.reduce((s, p) => s + p.missing, 0), gpu: new ArrayBuffer(n * ENTRY_BYTES) } as FarEntries;
  const bytes = new Uint8Array(all.gpu);
  let o = 0;
  for (const p of parts) { bytes.set(new Uint8Array(p.gpu), o); o += p.gpu.byteLength; }
  for (const k of ['name', 'light', 'rank', 'eta', 'address', 'offset', 'velocity'] as const) {
    const whole = new (parts[0]![k].constructor as Float32ArrayConstructor)(parts.reduce((s, p) => s + p[k].length, 0));
    let at = 0;
    for (const p of parts) { whole.set(p[k] as Float32Array, at); at += p[k].length; }
    (all as unknown as Record<string, unknown>)[k] = whole;
  }
  const rows = Array.from({ length: n }, (_, i) => i), r = all.rank, m = all.name, s = low ? 1 : -1;
  rows.sort((a, b) => s * (r[a]! - r[b]!) || m[2 * a]! - m[2 * b]! || m[2 * a + 1]! - m[2 * b + 1]!);
  return pickRows(all, rows);
}

type Remote = { [K in 'tile' | 'record' | 'pair' | 'mean' | 'density' | 'locate' | 'pick']: Catalogue[K] } & { save(): Promise<ArrayBuffer>; load(saved: ArrayBuffer): Promise<void> };
export class Pool {
  private next = 1; private waiting = new Map<number, [(v: unknown) => void, (e: Error) => void]>();
  private readonly crew: Post[];
  constructor(n: number, make: () => Post, options: Options = {}) {
    this.crew = Array.from({ length: n }, make);
    for (const w of this.crew) {
      w.onmessage = ({ data }) => { const p = this.waiting.get(data.id); this.waiting.delete(data.id); if (data.error) p?.[1](new Error(data.error)); else p?.[0](data.value); };
      w.postMessage({ id: 0, method: 'open', args: [options] } satisfies Call);
    }
  }
  private ask<T>(i: number, method: string, ...args: unknown[]) {
    return new Promise<T>((yes, no) => { const id = this.next++; this.waiting.set(id, [yes as (v: unknown) => void, no]); this.crew[i % this.crew.length]!.postMessage({ id, method, args } satisfies Call); });
  }
  async look(c: Cone, max = Infinity): Promise<FarEntries> {
    const n = this.crew.length, e = join(await Promise.all(this.crew.map((_, i) => this.ask<FarEntries>(i, 'look', { ...c, share: [i, n] }))), c.cut.magnitude !== undefined);
    return e.count > max ? pickRows(e, Array.from({ length: max }, (_, i) => i)) : e;
  }
  within(at: Place, radius: number, clock: Clock, leastHalo?: number) { return this.ask<FarEntries>(0, 'within', at, radius, clock, leastHalo); }
  /** Questions about one place or galaxy, asked of the worker named by `who`: ask neighbours of the same one, it holds their tiles. */
  to(who: number): Remote {
    return new Proxy({} as Remote, { get: (_, method: string) => (...args: unknown[]) => this.ask(who, method, ...args) });
  }
  /** How many workers there are: a search is split among them, so tiles kept by one are of use to the same one of as many. */
  get size() { return this.crew.length; }
  close() { for (const w of this.crew) w.terminate?.(); }
}
export { addressRow, type Address };
