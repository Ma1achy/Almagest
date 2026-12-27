const FIRST_MS = 1000, LONGEST_MS = 30000;
const TOLD = 3;
const LEFT_MS = 60000;

export class Setbacks {
  private readonly all = new Map<string, { why: string; tries: number; dueMs: number }>();

  add(key: string, why: string): number {
    const now = performance.now(), tries = (this.all.get(key)?.tries ?? 0) + 1, ms = Math.min(LONGEST_MS, FIRST_MS * 2 ** (tries - 1));
    for (const [k, { dueMs }] of this.all) if (now - dueMs > LEFT_MS) this.all.delete(k);
    this.all.set(key, { why, tries, dueMs: now + ms });
    return ms;
  }

  waits(key: string) { return (this.all.get(key)?.dueMs ?? 0) > performance.now(); }

  over(key: string) { this.all.delete(key); }
  clear() { this.all.clear(); }

  get retries() { return [...this.all].map(([key, { why, tries }]) => ({ key, why, tries })); }

  get told() { return [...this.all].filter(([, { tries }]) => tries >= TOLD).map(([key, { why, tries }]) => `${key.split(/[[{]/, 1)[0]}: ${why.split('\n', 1)[0]} (${tries} times, tried again)`); }
}
