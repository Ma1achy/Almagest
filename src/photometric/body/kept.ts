import { atOnce, inSlices } from '../slices';

/** The last few results of long work, by what they were made from. */
export class Kept<T> {
  private readonly held = new Map<string, T>();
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
  /** Made in slices, for a get that comes later. */
  async soon(key: string, work: () => Generator<void, T>): Promise<void> { if (!this.held.has(key)) this.put(key, await inSlices(work())); }
}
