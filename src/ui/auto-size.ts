/**
 * How many dots the engine's picture has for each point of the window, and how many of them the march has for its own, chosen by the machine
 * itself. The picture has the screen's own dots, moving too: stars, ground and lens are as sharp as the screen. What the march of gas, dust and
 * smooth light cannot do in time while the eye moves it does with fewer dots; under a view that stands it has all of them too, or as many as one
 * picture can have within `LONGEST`. Only where even the smallest march is too slow in motion the picture itself goes down to one dot a point.
 * The numbers change only when a motion begins, or under a view that stands, where the picture before stays until the sharper one is whole.
 */
/** Pictures of a motion below which nothing is learned from it, and how long the eye must stand, ms. */
const LEAST = 12, STANDS = 400;
/** ms a picture: with less there is room for more dots, with more there are too many. The better of a wider choice is not tried again for a while. */
const ROOM = 20, SLOW = 36, AGAIN = 120_000;
/** ms that one picture may be expected to take at the size a view that stands is given: a longer one can cost the graphics device. */
const LONGEST = 1500;

/** Dots a point of the window: of the picture, and of the march's own. */
export interface Dots { picture: number; march: number }
/** To take now. `stand`: under a view that stands. */
export interface Change extends Dots { stand: boolean }
const same = (a: Dots, b: Dots) => Math.abs(a.picture - b.picture) + Math.abs(a.march - b.march) < 1e-6;

export class AutoSize {
  /** The step taken now, and in the next motion: places in `steps`. */
  private at = 1; private inMotion = 1;
  private pose = ''; private movedAt = -Infinity; private moving = false; private drewAt = 0; private times: number[] = [];
  /** ms the last pictures took, at the step they were drawn at. */ private cost: { ms: number; of: Dots } | null = null;
  private tooMany = { step: Infinity, until: 0 };

  /** `full`: the screen's own dots a point. */
  constructor(private readonly full: () => number) {}

  /** From the least to all. The first is one dot a point throughout. */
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
    if (ms > SLOW && this.inMotion > 0) { this.tooMany = { step: this.inMotion, until: now + AGAIN }; this.inMotion--; }
    else if (ms < ROOM && up < this.steps().length && (up < this.tooMany.step || now > this.tooMany.until)) this.inMotion = up;
  }
  /** At most so long a picture of this step may take, by the last ones: as if all of it grew with what grows most. */
  private guess(to: Dots): number { const { ms, of } = this.cost!; return ms * Math.max(1, to.march / of.march, to.picture / of.picture) ** 2; }

  /**
   * Once a frame. `pose`: the view, whatever the picture's size; `drew`: a picture was drawn; `whole`: nothing of it is still to come;
   * `free`: the picture may be exchanged now.
   */
  step(now: number, pose: string, drew: boolean, whole: boolean, free = true): Change | null {
    const steps = this.steps(), last = steps.length - 1;
    // Another screen, with fewer steps.
    this.at = Math.min(this.at, last); this.inMotion = Math.min(this.inMotion, last);
    if (drew) {
      const ms = now - this.drewAt;
      if (this.drewAt) this.cost = { ms: this.cost && same(this.cost.of, this.now) ? Math.max(ms, .7 * this.cost.ms + .3 * ms) : ms, of: this.now };
      // Pictures that only refine after a motion say nothing of it.
      if (this.drewAt && (pose !== this.pose || !this.moving)) { this.times.push(ms); if (this.times.length > 40) this.times.shift(); }
      this.drewAt = now;
    } else if (whole) this.drewAt = 0;
    if (pose !== this.pose) {
      const first = !this.pose; this.pose = pose; this.movedAt = now;
      if (this.moving || first) return null;
      this.moving = true; return this.take(this.inMotion, false);
    }
    if (now - this.movedAt < STANDS) return null;
    if (this.moving) { this.moving = false; if (this.at === this.inMotion) this.learn(now); this.times = []; }
    if (!free || this.at >= last) return null;
    if (whole) {
      // Nothing was timed yet: one step, whose pictures say what the next would take.
      let to = this.at; for (let k = this.at + 1; k <= last && (this.cost ? this.guess(steps[k]!) < LONGEST : k === this.at + 1); k++) to = k;
      return to > this.at ? this.take(to, true) : null;
    }
    // The view stands but the scene goes on, and never comes to rest: as in a motion.
    if (this.times.length < 40 || this.at !== this.inMotion) return null;
    this.learn(now); return this.take(this.inMotion, true);
  }
}
