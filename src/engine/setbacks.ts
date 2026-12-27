/** What failed and is tried again: after a second, then after twice as long each time, for as long as it is wanted. Until it is there, what stands above it is shown. */
const FIRST_MS = 1000, LONGEST_MS = 30000;
/** Failed so often, it is told of; it is tried again all the same. */
const TOLD = 3;
/** Nobody asked for it this long after it was due: forgotten. */
const LEFT_MS = 60000;

export class Setbacks {
  private readonly all = new Map<string, { why: string; tries: number; dueMs: number }>();

  /** Gives the time until it is due again, ms. */
  add(key: string, why: string): number {
    const now = performance.now(), tries = (this.all.get(key)?.tries ?? 0) + 1, ms = Math.min(LONGEST_MS, FIRST_MS * 2 ** (tries - 1));
    for (const [k, { dueMs }] of this.all) if (now - dueMs > LEFT_MS) this.all.delete(k);
    this.all.set(key, { why, tries, dueMs: now + ms });
    return ms;
  }

  /** It failed, and it is too soon to try again. */
  waits(key: string) { return (this.all.get(key)?.dueMs ?? 0) > performance.now(); }

  over(key: string) { this.all.delete(key); }
  clear() { this.all.clear(); }

  get retries() { return [...this.all].map(([key, { why, tries }]) => ({ key, why, tries })); }

  /** Those that go on failing, with the reason. */
  get told() { return [...this.all].filter(([, { tries }]) => tries >= TOLD).map(([key, { why, tries }]) => `${key.split(/[[{]/, 1)[0]}: ${why.split('\n', 1)[0]} (${tries} times, tried again)`); }
}
