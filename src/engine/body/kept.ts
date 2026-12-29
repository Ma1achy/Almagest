import { atOnce, inSlices } from '../../makers/galaxy/slices';

/** The last few results of long work, by what they were made from. */
export class Kept<T> {
  private readonly held = new Map<string, T>();
  /** Being made in slices. */
  private readonly coming = new Map<string, Promise<void>>();
  constructor(private readonly most = 12) {}
  private put(key: string, made: T): T {
    this.held.delete(key); this.held.set(key, made);
    if (this.held.size > this.most) this.held.delete(this.held.keys().next().value!);
    return made;
  }
  /** Only if it is there already. */
  peek(key: string): T | undefined { return this.held.get(key); }
  /** Made here and now if it is not there. */
  get(key: string, work: () => Generator<void, T>): T { return this.put(key, this.held.get(key) ?? atOnce(work())); }
  /** Made in slices, for a get that comes later. Asked again meanwhile it is the same work; it ends where somebody could not wait and made it at once. */
  soon(key: string, work: () => Generator<void, T>): Promise<void> {
    if (this.held.has(key)) return Promise.resolve();
    let p = this.coming.get(key);
    if (!p) this.coming.set(key, p = inSlices(this.unlessHeld(key, work())).then(made => { if (made) this.put(key, made.is); }).finally(() => { this.coming.delete(key); }));
    return p;
  }
  private *unlessHeld(key: string, work: Generator<void, T>): Generator<void, { is: T } | null> {
    for (;;) { if (this.held.has(key)) return null; const step = work.next(); if (step.done) return { is: step.value }; yield; }
  }
}
