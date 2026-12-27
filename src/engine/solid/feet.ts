/** Somebody on foot on a world as it is drawn: the ground of the finest pages there are, its sea, and the things that stand about (near.ts), for the visitor (visitor.ts). */
import { CELLS, direction } from '../../core/math/cube';
import { NOT_MADE, type Matter, type Relief } from './ground';
import { Space, type Put } from './space';
import { along, cross, dot, len, mul, sub, unit, type V3 } from './vec';
import { AFLOAT, DT, FLOAT, STILL, between, freeSpot, step, viewOf, visitor, type Visitor, type World } from './visitor';

/** What the ground of a ball is. `d`: a unit vector on its axes; heights over the ball, m. */
export interface Footing { radiusM: number; gravity: number; height(d: V3): number; matter?(d: V3): Matter; uncertainM?: Relief['uncertainM']; /** There is a sea over all that lies under 0. */ sea?: boolean; /** Height of its waves there, foot to crest, m. */ waves?(): number; /** Another number when heights may have changed. */ version(): number }
export interface Steps { forward: number; right: number; up: number; fast: boolean; pace?: number }

/** How much higher than a reading at one place the ground within a reach may be: RISE x reach + BUMP (cloud/solid-ground, land.ts: measured in 1,620 places, and twice that). `WIDE`: of the cells that decide, m. */
const RISE = 1, BUMP = 6, WIDE = 0.5, MOST_M = 23000, LEAST_M = -12000;
export const reliefOf = (on: Footing): Relief => ({
  radiusM: on.radiusM, most: MOST_M, least: LEAST_M, cellM: WIDE, matter: on.matter && (d => on.matter!(d)), uncertainM: on.uncertainM && (d => on.uncertainM!(d)),
  top: (d, reach) => on.uncertainM?.(d) === NOT_MADE ? MOST_M : on.height(d) + RISE * reach + BUMP,
  ...on.sea && { water: d => { const deep = -on.height(d); return deep > 0 ? 0.5 * Math.min(on.waves?.() ?? 0, 0.6 * deep) : 0; } },
  heights: (face, level, x0, y0, n) => { const a = new Float64Array((n + 1) ** 2), half = CELLS / 2 * 2 ** level; for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) a[y * (n + 1) + x] = on.height(direction(face, (x0 + x) / half - 1, (y0 + y) / half - 1)); return a; },
});
/** The eye was moved by somebody else when it is farther from where it was put, m. */
const SAME = 0.02;
/** From how high over the water, m, one goes in without a fall, and how long that takes, s. */
const OVER = 2.6, SINK = 1.8;
/** Steps in one call. */
const MOST = 12;

export class Feet {
  private readonly space: Space; private readonly world: World;
  private who: Visitor | null = null; private shown: V3 | null = null; private version: number;
  /** So much the picture's eye is still over the one that swims, m, and since how many seconds it sinks. */
  private sinks: { from: number; s: number } | null = null;
  /** `eyes`: how high they are over the feet, m. */
  constructor(readonly name: string, private readonly on: Footing, private readonly eyes: number) {
    this.version = on.version(); this.space = new Space({ relief: reliefOf(on) }); this.world = { space: this.space, gravity: on.gravity, eyes };
  }
  /** Before a part of a step that is only looked at: called, it is as it was. */
  noted(): () => void { const { who, shown, sinks } = this, was = who && { ...who }, had = sinks && { ...sinks }; return () => { this.who = was; this.shown = shown; this.sinks = had; }; }
  get speed(): number { return this.who ? len(this.who.v) : 0; }
  /** What it stands on: 'ground', the kind of a thing, or 'water' where it swims; nothing in the air. */
  get stands(): string | undefined { return this.who?.swims ? 'water' : this.who?.stands; }

  /** Who begins to walk here: out of the wall or the rock a flight has ended in, and into the sea without a splash, once one steps in (`aboard`). */
  private begin(eye: V3, ahead: V3): Visitor {
    const s = visitor(eye, ahead), relief = this.space.contents.relief, up = unit(eye), alt = len(eye) - relief.radiusM; s.high = this.eyes; this.shown = null; this.sinks = null;
    const level = relief.water?.(up), over = level === undefined ? 0 : alt - level - AFLOAT;
    if (level !== undefined && over > 0 && over < OVER && level - this.space.ground.height(up) > 1.2) {
      const swims: Visitor = { ...s, eye: mul(up, relief.radiusM + level + AFLOAT), high: FLOAT, swims: true };
      // Not from a deck or a rock that stands in the sea.
      if (freeSpot(this.space, swims).moved === 0 && !this.space.sweep(eye, sub(swims.eye, eye), { r: 0.1, tall: 0, up })) { this.sinks = { from: over, s: 0 }; return swims; }
    }
    this.free(s); return s;
  }
  /** Over deep water after a landing one is as on a small boat, the eyes as high as on land, until one steps in. */
  private aboard(eye: V3): boolean {
    const relief = this.space.contents.relief, up = unit(eye), level = relief.water?.(up); if (level === undefined) return false;
    const high = len(eye) - relief.radiusM; return high > 1 && high < OVER && high > level + 0.3 && level - this.space.ground.height(up) > 1.2;
  }
  /** Out of what it is inside of, to the nearest free place. */
  private free(s: Visitor): void { const f = freeSpot(this.space, s); if (f.moved > 0) { s.eye = f.eye; s.v = [0, 0, 0]; s.on = s.rest = s.swims = false; s.lag = 0; } }

  /** `share` steps from `eye`, or a part of one, on the axes of the ground. `right` tells their hand: the frames of worlds are left-handed. Where the eye is then; null while nothing changes. */
  go(eye: V3, ahead: V3, right: V3, w: Steps, puts: readonly Put[], share = 1): V3 | null {
    if (this.version !== this.on.version()) { this.version = this.on.version(); this.space.ground.forget(); if (this.who) this.who.rest = false; }
    if (this.space.puts !== puts) {
      this.space.puts = puts; const s = this.who;
      // What was still being made may have come about somebody who was there first.
      if (s) { s.rest = false; if (this.space.within(s.eye)) this.free(s); }
    }
    if (!this.who || !this.shown || len(sub(eye, this.shown)) > SAME) {
      if (!w.forward && !w.right && !w.up && this.aboard(eye)) { this.who = this.shown = this.sinks = null; return null; }
      this.who = this.begin(eye, ahead);
    }
    const s = this.who; s.ahead = unit(ahead); s.top = unit(cross(right, s.ahead));
    if (dot(s.top, eye) < 0) s.top = mul(s.top, -1);
    const hand = dot(cross(s.ahead, s.top), right) < 0 ? -1 : 1, was = viewOf(s);
    // As many steps as the time asked for holds: whoever calls more seldom does not walk or fall more slowly. A tenth of a second at most: a page that slept does not catch up.
    for (let n = Math.min(MOST, Math.max(1, Math.round(share))); n > 0; n--) step(this.world, s, { ...STILL, ahead: w.forward, aside: hand * w.right, rise: w.up, jump: w.up > 0.5, crouch: w.up < -0.5, run: w.fast, pace: w.pace });
    let to = share < 1 ? between(was, viewOf(s), share).eye : viewOf(s).eye;
    if (this.sinks) { const q = this.sinks, k = Math.min(1, (q.s += share * DT) / SINK); if (k < 1) to = along(to, unit(s.eye), q.from * (1 - k * k * (3 - 2 * k))); else this.sinks = null; }
    if (this.shown && len(sub(to, this.shown)) < 1e-5) return null;
    this.shown = [...to]; return to;
  }
}
