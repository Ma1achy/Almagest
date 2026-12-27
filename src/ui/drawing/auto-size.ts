const LEAST = 12, STANDS_MS = 400;
const ROOM_MS = 20, SLOW_MS = 36, AGAIN_MS = 120_000;
const LONGEST_MS = 1500;

export interface Dots { picture: number; march: number }
export interface Change extends Dots { stand: boolean }
const same = (a: Dots, b: Dots) => Math.abs(a.picture - b.picture) + Math.abs(a.march - b.march) < 1e-6;

export class AutoSize {
  private at = 1; private inMotion = 1;
  private pose = ''; private movedAt = -Infinity; private moving = false; private drewAt = 0; private times: number[] = [];
    private cost: { ms: number; of: Dots } | null = null;
  private tooMany = { step: Infinity, until: 0 };

  constructor(private readonly full: () => number) {}

  private steps(): Dots[] {
    const f = Math.max(1, this.full()), all = [{ picture: 1, march: 1 }];
    if (f > 1) all.push({ picture: f, march: 1 });
    if (f > 1.4) all.push({ picture: f, march: (1 + f) / 2 });
    if (f > 1) all.push({ picture: f, march: f });
    return all;
  }
  get now(): Dots { const s = this.steps(); return s[Math.min(this.at, s.length - 1)]!; }
  private middle(): number { const t = [...this.times].sort((a, b) => a - b); return t[t.length >> 1]!; }
  private take(step: number, stand: boolean): Change | null { const was = this.now; this.times = []; this.at = step; return same(was, this.now) ? null : { ...this.now, stand }; }
  private learn(now: number): void {
    if (this.times.length < LEAST) return;
    const ms = this.middle(), up = this.inMotion + 1;
    if (ms > SLOW_MS && this.inMotion > 0) { this.tooMany = { step: this.inMotion, until: now + AGAIN_MS }; this.inMotion--; }
    else if (ms < ROOM_MS && up < this.steps().length && (up < this.tooMany.step || now > this.tooMany.until)) this.inMotion = up;
  }
  private guess(to: Dots): number { const { ms, of } = this.cost!; return ms * Math.max(1, to.march / of.march, to.picture / of.picture) ** 2; }

  step(now: number, pose: string, drew: boolean, whole: boolean, free = true): Change | null {
    const steps = this.steps(), last = steps.length - 1;
    this.at = Math.min(this.at, last); this.inMotion = Math.min(this.inMotion, last);
    if (drew) {
      const ms = now - this.drewAt;
      if (this.drewAt) this.cost = { ms: this.cost && same(this.cost.of, this.now) ? Math.max(ms, .7 * this.cost.ms + .3 * ms) : ms, of: this.now };
      if (this.drewAt && (pose !== this.pose || !this.moving)) { this.times.push(ms); if (this.times.length > 40) this.times.shift(); }
      this.drewAt = now;
    } else if (whole) this.drewAt = 0;
    if (pose !== this.pose) {
      const first = !this.pose; this.pose = pose; this.movedAt = now;
      if (this.moving || first) return null;
      this.moving = true; return this.take(this.inMotion, false);
    }
    if (now - this.movedAt < STANDS_MS) return null;
    if (this.moving) { this.moving = false; if (this.at === this.inMotion) this.learn(now); this.times = []; }
    if (!free || this.at >= last) return null;
    if (whole) {
      let to = this.at; for (let k = this.at + 1; k <= last && (this.cost ? this.guess(steps[k]!) < LONGEST_MS : k === this.at + 1); k++) to = k;
      return to > this.at ? this.take(to, true) : null;
    }
    if (this.times.length < 40 || this.at !== this.inMotion) return null;
    this.learn(now); return this.take(this.inMotion, true);
  }
}
