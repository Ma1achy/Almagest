/**
 * Work off the page's thread: one queue for every kind. Asked anew each frame, so what nobody wants any more is never begun; the largest error on the
 * screen goes first. What is made is kept by its record: the same stone asked for twice is made once.
 */
import type { AnyKind, Made } from './kind';

/** Who does the work: the browser's workers (crew.ts), or a test. */
export interface Crew { readonly size: number; run(kind: string, job: string, data: unknown, estimateMs: number): Promise<Made>; stop(): void }
interface Wish { key: string; kind: AnyKind; job: string; data: unknown; priority: number }

const texts = new WeakMap<object, string>();
/** A record in words, worked out once: records do not change, a changed one is another object. */
export function recordText(data: unknown): string {
  if (typeof data !== 'object' || !data) return JSON.stringify(data);
  let t = texts.get(data);
  if (t === undefined) texts.set(data, t = JSON.stringify(data));
  return t;
}
export const jobKey = (kind: AnyKind, job: string, data: unknown): string => `${kind.id}|${job}|${recordText(data)}`;
export const madeBytes = (m: Made): number => m.index.byteLength + m.words.byteLength;

export class Jobs {
  private wishes = new Map<string, Wish>();
  private readonly running = new Set<string>();
  private readonly failed = new Set<string>();
  private done: { key: string; made: Made }[] = [];
  readonly count = { made: 0, failed: 0 };

  constructor(private readonly crew: Crew, private readonly onDone: () => void = () => {}, private readonly say: (text: string, error: unknown) => void = (t, e) => console.error(t, e)) {}

  /** Once a frame, for everything a picture lacks. `priority`: its error on the screen now, px. */
  ask(kind: AnyKind, job: string, data: unknown, priority: number): string {
    const key = jobKey(kind, job, data), had = this.wishes.get(key);
    if (!this.running.has(key) && !this.failed.has(key) && !this.done.some(d => d.key === key)) {
      if (had) had.priority = Math.max(had.priority, priority); else this.wishes.set(key, { key, kind, job, data, priority });
    }
    return key;
  }
  /** Ends the frame's asking: begins what there is room for, and forgets the rest of the wishes. */
  begin(): void {
    const list = [...this.wishes.values()].sort((a, b) => b.priority - a.priority || (a.key < b.key ? -1 : 1));
    this.wishes.clear();
    this.waiting = list.length;
    for (const w of list) {
      if (this.running.size >= this.crew.size) break;
      this.waiting--; this.running.add(w.key);
      const end = () => { this.running.delete(w.key); this.onDone(); };
      this.crew.run(w.kind.id, w.job, w.data, w.kind.jobs![w.job]!.estimateMs).then(made => { this.done.push({ key: w.key, made }); this.count.made++; end(); }, (error: unknown) => {
        // The coarser level goes on being drawn. Asked again it would only fail again.
        this.failed.add(w.key); this.count.failed++;
        this.say(`The work '${w.job}' for '${w.kind.id}' failed; it stays at a coarser level.`, error);
        end();
      });
    }
  }
  private waiting = 0;
  /** What has come, up to so many bytes, at least one: in the order of names, so that nothing depends on who was first. */
  take(maxBytes: number): { key: string; made: Made }[] {
    this.done.sort((a, b) => a.key < b.key ? -1 : 1);
    let n = 0, bytes = 0;
    while (n < this.done.length && (n === 0 || bytes + madeBytes(this.done[n]!.made) <= maxBytes)) bytes += madeBytes(this.done[n++]!.made);
    return this.done.splice(0, n);
  }
  hopeless(key: string): boolean { return this.failed.has(key); }
  /** Nothing asked for is still to come. */
  get idle(): boolean { return !this.waiting && !this.running.size && !this.done.length; }
  stop(): void { this.crew.stop(); }
}
