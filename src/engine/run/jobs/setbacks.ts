import { deadlineAction } from '../../../core/workers/deadline-action';
import { profileMs } from '../../../core/tape/profile';
const FIRST_MS = 1000, LONGEST_MS = 30000;
const TOLD = 3;
const LEFT_MS = 60000;

export class Setbacks {
  private readonly all = new Map<string, { why: string; tries: number; dueMs: number; wake?: () => void }>();
  private readonly deadline: ReturnType<typeof deadlineAction>;

  constructor(private readonly nowMs = profileMs) { this.deadline = deadlineAction(nowMs); }

  add(key: string, why: string, wake?: () => void) {
    const now = this.nowMs(), tries = (this.all.get(key)?.tries ?? 0) + 1, ms = Math.min(LONGEST_MS, FIRST_MS * 2 ** (tries - 1));
    for (const [k, { dueMs, wake: waiting }] of this.all) if (!waiting && now - dueMs > LEFT_MS) this.all.delete(k);
    this.all.set(key, { why, tries, dueMs: now + ms, wake });
    this.schedule();
    return ms;
  }

  private schedule() {
    let dueMs = Infinity;
    for (const entry of this.all.values()) if (entry.wake) dueMs = Math.min(dueMs, entry.dueMs);
    if (dueMs === Infinity) this.deadline.cancel();
    else this.deadline.at(dueMs, () => {
      const now = this.nowMs();
      for (const entry of this.all.values()) {
        if (!entry.wake || now < entry.dueMs) continue;
        const wake = entry.wake;
        delete entry.wake;
        wake();
      }
      this.schedule();
    });
  }

  waits(key: string) { return (this.all.get(key)?.dueMs ?? 0) > this.nowMs(); }

  over(key: string) { if (this.all.delete(key)) this.schedule(); }
  clear() { this.all.clear(); this.deadline.cancel(); }

  get retries() { const now = this.nowMs(); return [...this.all].map(([key, { why, tries, dueMs }]) => ({ key, why, tries, againMs: Math.max(0, dueMs - now) })); }

  get told() { return [...this.all].filter(([, { tries }]) => tries >= TOLD).map(([key, { why, tries }]) => `${key.split(/[[{]/, 1)[0]}: ${why.split('\n', 1)[0]} (${tries} times, tried again)`); }
}
