import type { FirstSky } from '../sky/opening';
import type { Survey } from '../address/survey';
// The catalogue behind workers. `pool.look(cone)` splits a search between them and joins the
// parts; the answer is the same to the last bit for any number of workers.
//
//   const sky = new Pool(4, failed => spawn('universe', () => new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' }), failed));
import { noteFault } from '../../core/spawn';
import { pickRows } from '../catalogue/entries';
import { addressRow, compareAddress } from '../rows';
import type { Options } from '../catalogue/index';
import { ENTRY_BYTES, type Address, type Catalogue, type Clock, type Cone, type FarEntries, type Haloes, type Place } from '../interface';

/** What pool and worker say to each other. */
export interface Call { id: number; method: string; args: unknown[] }
export interface Reply { id: number; value?: unknown; error?: string; /** A part; the last word has none. */ more?: boolean }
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
  rows.sort((a, b) => s * (r[a]! - r[b]!) || m[2 * a]! - m[2 * b]! || m[2 * a + 1]! - m[2 * b + 1]! || compareAddress(addressRow(all, a), addressRow(all, b)));
  return pickRows(all, rows);
}

type Remote = { [K in 'tile' | 'record' | 'pair' | 'mean' | 'density' | 'locate' | 'pick']: Catalogue[K] } & { firstSky(): Promise<FirstSky>; save(): Promise<ArrayBuffer>; load(saved: ArrayBuffer): Promise<void> };
/** Times that a worker is hired again. */
const TRIES = 3;
export class Pool {
  private next = 1; private waiting = new Map<number, [(v: unknown) => void, (e: Error) => void, who: number, each?: (part: unknown) => void]>();
  /** Times that each of them failed; past TRIES it is not hired again, and what it is asked is refused. */
  private readonly failures: number[]; private closed = false;
  private readonly crew: Post[];
  /** `make` gives a worker, and calls `failed` when it died, did not start or gave an answer that cannot be read. */
  constructor(n: number, private readonly make: (failed: (why: string) => void) => Post, private readonly options: Options = {}) {
    this.failures = Array.from({ length: n }, () => 0);
    this.crew = Array.from({ length: n }, (_, i) => this.hire(i));
  }
  private hire(i: number): Post {
    const w = this.make(why => { if (this.crew[i] === w && !this.closed) this.lost(i, why); });
    w.onmessage = ({ data }) => {
      const p = this.waiting.get(data.id);
      if (data.more) { p?.[3]?.(data.value); return; }
      this.waiting.delete(data.id);
      if (!data.error) p?.[0](data.value); else if (p) p[1](new Error(data.error)); else noteFault('The catalogue of galaxies could not be opened', data.error);
    };
    w.postMessage({ id: 0, method: 'open', args: [this.options] } satisfies Call);
    return w;
  }
  /** Its questions go back to who asked them; a new one takes its place. */
  private lost(i: number, why: string): void {
    for (const [id, [, no, who]] of [...this.waiting]) if (who === i) { this.waiting.delete(id); no(new Error(`A worker of the catalogue failed: ${why}`)); }
    this.crew[i]!.terminate?.();
    if (++this.failures[i]! <= TRIES) this.crew[i] = this.hire(i);
  }
  private ask<T>(i: number, method: string, ...args: unknown[]) {
    if (this.closed) return Promise.reject<T>(new Error('Catalogue closed'));
    const who = i % this.crew.length;
    if (this.failures[who]! > TRIES) return Promise.reject<T>(new Error('A worker of the catalogue failed too often'));
    return new Promise<T>((yes, no) => { const id = this.next++; this.waiting.set(id, [yes as (v: unknown) => void, no, who]); this.crew[who]!.postMessage({ id, method, args } satisfies Call); });
  }
  async look(c: Cone, max = Infinity): Promise<FarEntries> {
    const n = this.crew.length, e = join(await Promise.all(this.crew.map((_, i) => this.ask<FarEntries>(i, 'look', { ...c, share: [i, n] }))), c.cut.magnitude !== undefined);
    return e.count > max ? pickRows(e, Array.from({ length: max }, (_, i) => i)) : e;
  }
  /** `each` gets the galaxies as they are found, by all workers, in no order. The promise ends when there are no more, or when `stop` has told them to stop. */
  async stream(c: Cone, each: (part: FarEntries) => void, stop?: AbortSignal, report?: (parts: Survey[]) => void, from?: Place) {
    const surveys: Survey[] = [];
    await this.parts<FarEntries & { survey?: Survey }>(report ? 'survey' : 'stream', share => [{ ...c, share }, from],
      part => { if (part.survey) surveys.push(part.survey); else each(part); }, stop);
    if (!stop?.aborted) report?.(surveys);
  }
  haloes(at: Place, radius: number, clock: Clock, least: number, each: (part: Haloes) => void, stop?: AbortSignal) { return this.parts('haloes', share => [at, radius, clock, least, share], each, stop); }
  private async parts<T>(method: string, args: (share: [number, number]) => unknown[], each: (part: T) => void, stop?: AbortSignal): Promise<void> {
    if (stop?.aborted) return;
    const n = this.crew.length, tell = (part: unknown) => { if (!stop?.aborted) each(part as T); };
    await Promise.all(this.crew.map((_, who) => {
      if (this.failures[who]! > TRIES) return Promise.reject<void>(new Error('A worker of the catalogue failed too often'));
      return new Promise<void>((yes, no) => {
        const id = this.next++, halt = () => { this.crew[who]!.postMessage({ id: 0, method: 'stop', args: [id] } satisfies Call); };
        const over = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { stop?.removeEventListener('abort', halt); f(...a); };
        this.waiting.set(id, [over(() => yes()), over(no), who, tell]); stop?.addEventListener('abort', halt, { once: true });
        this.crew[who]!.postMessage({ id, method, args: args([who, n]) } satisfies Call);
      });
    }));
  }
  within(at: Place, radius: number, clock: Clock, leastHalo?: number) { return this.ask<FarEntries>(0, 'within', at, radius, clock, leastHalo); }
  /** Questions about one place or galaxy, asked of the worker named by `who`: ask neighbours of the same one, it holds their tiles. */
  to(who: number): Remote {
    return new Proxy({} as Remote, { get: (_, method: string) => (...args: unknown[]) => this.ask(who, method, ...args) });
  }
  /** How many workers there are: a search is split among them, so tiles kept by one are of use to the same one of as many. */
  get size() { return this.crew.length; }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const [, reject] of this.waiting.values()) reject(new Error('Catalogue closed'));
    this.waiting.clear();
    for (const w of this.crew) w.terminate?.();
  }
}
export { addressRow, type Address };
