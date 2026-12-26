/**
 * How many dots the engine's picture has for each point of the window, chosen by the machine itself. A view that stands ends at the screen's own
 * dots, or at as many as one picture can have within `LONGEST`. While the eye moves there are as many as the machine draws in time, never fewer than one a point. The number changes only when a motion
 * begins, or under a view that stands, where the picture before stays until the sharper one is whole.
 */
/** Pictures of a motion below which nothing is learned from it, and how long the eye must stand, ms. */
const LEAST = 12, STANDS = 400;
/** ms a picture: with less there is room for more dots, with more there are too many. The better of a wider choice is not tried again for a while. */
const ROOM = 20, SLOW = 36, AGAIN = 120_000;
/** ms that one picture may be expected to take at the size a view that stands is given: a longer one can cost the graphics device. */
const LONGEST = 1500;

/** A number to take now. `stand`: under a view that stands. */
export interface Change { ratio: number; stand: boolean }

export class AutoSize {
  /** Dots a point now, and in the next motion. */
  ratio = 1; private inMotion = 1;
  private pose = ''; private movedAt = -Infinity; private moving = false; private drewAt = 0; private times: number[] = [];
  /** ms a picture takes at one dot a point, by the last ones that were drawn. */ private cost: number | null = null;
  private tooMany = { ratio: Infinity, until: 0 };

  /** `full`: the screen's own dots a point. */
  constructor(private readonly full: () => number) {}

  private steps(): number[] { const f = Math.max(1, this.full()); return f > 1.4 ? [1, (1 + f) / 2, f] : f > 1 ? [1, f] : [1]; }
  private more(now: number): number | undefined { return this.steps().find(s => s > this.inMotion + 1e-6 && (s < this.tooMany.ratio - 1e-6 || now > this.tooMany.until)); }
  private fewer(): number { return this.steps().filter(s => s < this.inMotion - 1e-6).at(-1) ?? 1; }
  private middle(): number { const t = [...this.times].sort((a, b) => a - b); return t[t.length >> 1]!; }
  private take(ratio: number, stand: boolean): Change | null { this.times = []; if (Math.abs(ratio - this.ratio) < 1e-6) return null; this.ratio = ratio; return { ratio, stand }; }
  private learn(now: number): void {
    if (this.times.length < LEAST) return;
    const ms = this.middle(), up = this.more(now);
    if (ms > SLOW && this.inMotion > 1) { this.tooMany = { ratio: this.inMotion, until: now + AGAIN }; this.inMotion = this.fewer(); }
    else if (ms < ROOM && up) this.inMotion = up;
  }

  /**
   * Once a frame. `pose`: the view, whatever the picture's size; `drew`: a picture was drawn; `whole`: nothing of it is still to come;
   * `free`: the picture may be exchanged now.
   */
  step(now: number, pose: string, drew: boolean, whole: boolean, free = true): Change | null {
    const full = this.steps().at(-1)!;
    if (this.ratio > full + 1e-6) { this.inMotion = Math.min(this.inMotion, full); return this.take(full, true); }
    // Pictures that only refine after a motion say nothing of it.
    if (drew) {
      const ms = now - this.drewAt;
      if (this.drewAt) { const c = ms / this.ratio ** 2; this.cost = this.cost === null ? c : Math.max(c, .7 * this.cost + .3 * c); }
      if (this.drewAt && (pose !== this.pose || !this.moving)) { this.times.push(ms); if (this.times.length > 40) this.times.shift(); }
      this.drewAt = now;
    } else if (whole) this.drewAt = 0;
    if (pose !== this.pose) {
      const first = !this.pose; this.pose = pose; this.movedAt = now;
      if (this.moving || first) return null;
      this.moving = true; return this.take(this.inMotion, false);
    }
    if (now - this.movedAt < STANDS) return null;
    if (this.moving) { this.moving = false; if (Math.abs(this.ratio - this.inMotion) < 1e-6) this.learn(now); this.times = []; }
    if (!free || this.ratio >= full - 1e-6) return null;
    if (whole) {
      // Nothing was timed yet: one step, whose pictures say what the next would take.
      const can = this.steps().filter(s => s > this.ratio + 1e-6 && (this.cost === null || this.cost * s * s < LONGEST)), to = this.cost === null ? can[0] : can.at(-1);
      return to === undefined ? null : this.take(to, true);
    }
    // The view stands but the scene goes on, and never comes to rest: as in a motion.
    if (this.times.length < 40 || this.ratio !== this.inMotion) return null;
    this.learn(now); return this.take(this.inMotion, true);
  }
}
