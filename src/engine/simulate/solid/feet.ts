import type { standingOn } from '../../../makers/land/planet-sites/land/ground/datum';
import type { Metres, MetresPerSecond2 } from '../../../core/units';
import { CELLS, direction } from '../../../core/math/geometry/cube';
import { NOT_MADE, type Matter, type Relief } from './ground/triangles';
import { Space, type Put } from './space';
import { along, cross, dot, len, mul, sub, unit, type Vector3 } from './geometry/vec';
import { AFLOAT, STEP_SECONDS, FLOAT, STILL, between, freeSpot, step, viewOf, visitor, type Visitor, type Wish, type World } from './visitor';
import { upOf } from './steering';

export interface Footing {
  radiusM: number;
  gravity: MetresPerSecond2;
  height(d: Vector3): Metres;
  matter?(d: Vector3): Matter;
  uncertainM?: Relief['uncertainM'];
  sea?: boolean;
  figure?: NonNullable<ReturnType<typeof standingOn>>;
  waves?(): Metres;
  version(): number }
export interface Steps { forward: number; right: number; up: number; fast: boolean; pace?: number }
export const wishOfSteps = (w: Steps, hand: number): Wish =>
  ({ ...STILL, ahead: w.forward, aside: hand * w.right, rise: w.up, jump: w.up > 0.5, crouch: w.up < -0.5, run: w.fast, pace: w.pace });

// source: cloud/solid-ground land.ts (measured in 1,620 places, x2)
const RISE = 1, BUMP = 6, WIDE = 0.5, MOST_M = 23000, LEAST_M = -12000;
export const reliefOf = (on: Footing): Relief => ({
  radiusM: on.radiusM, most: MOST_M + (on.figure?.mostM ?? 0), least: LEAST_M + (on.figure?.leastM ?? 0), plumb: on.figure?.plumb, cellM: WIDE, matter: on.matter && (d => on.matter!(d)), uncertainM: on.uncertainM && (d => on.uncertainM!(d)),
  top: (d, reach) => on.uncertainM?.(d) === NOT_MADE ? MOST_M + (on.figure?.mostM ?? 0) : on.height(d) + RISE * reach + BUMP,
  ...on.sea && { water: d => { const levelM = on.figure?.riseM(d) ?? 0, deep = levelM - on.height(d); return levelM + (deep > 0 ? 0.5 * Math.min(on.waves?.() ?? 0, 0.6 * deep) : 0); } },
  heights: (face, level, x0, y0, n) => {
    const a = new Float64Array((n + 1) ** 2), half = CELLS / 2 * 2 ** level;
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) a[y * (n + 1) + x] = on.height(direction(face, (x0 + x) / half - 1, (y0 + y) / half - 1));
    return a;
  },
});
export const SAME_EYE_M = 0.02;
const OVER_M = 2.6, SINK_S = 1.8;
const MOST = 12;

export class Feet {
  private readonly space: Space; private readonly world: World;
  private who: Visitor | null = null; private shown: Vector3 | null = null; private version: number;
  private sinks: { fromM: number; s: number } | null = null;
  constructor(readonly name: string, private readonly on: Footing, private readonly eyesM: number) {
    this.version = on.version(); this.space = new Space({ relief: reliefOf(on) }); this.world = { space: this.space, gravity: on.gravity, eyes: eyesM };
  }
  noted(): () => void { const { who, shown, sinks } = this, was = who && { ...who }, had = sinks && { ...sinks };
  return () => { this.who = was;
  this.shown = shown;
  this.sinks = had; }; }
  upAt(eye: Vector3): Vector3 { const d = unit(eye); return this.on.figure?.plumb(d).up ?? d; }
  get speed(): number { return this.who ? len(this.who.v) : 0; }
  get stands(): string | undefined { return this.who?.swims ? 'water' : this.who?.stands; }

  private begin(eye: Vector3, ahead: Vector3): Visitor {
    const s = visitor(eye, ahead), relief = this.space.contents.relief, up = unit(eye), alt = len(eye) - relief.radiusM;
    s.high = this.eyesM;
    this.shown = null;
    this.sinks = null;
    const level = relief.water?.(up), over = level === undefined ? 0 : alt - level - AFLOAT;
    if (level !== undefined && over > 0 && over < OVER_M && level - this.space.ground.height(up) > 1.2) {
      const swims: Visitor = { ...s, eye: mul(up, relief.radiusM + level + AFLOAT), high: FLOAT, swims: true };
      if (freeSpot(this.space, swims).moved === 0 && !this.space.sweep(eye, sub(swims.eye, eye), { r: 0.1, tall: 0, up })) { this.sinks = { fromM: over, s: 0 };
      return swims; }
    }
    this.free(s); return s;
  }
  private aboard(eye: Vector3): boolean {
    const relief = this.space.contents.relief, up = unit(eye), level = relief.water?.(up); if (level === undefined) return false;
    const high = len(eye) - relief.radiusM, over = high - (this.on.figure?.riseM(up) ?? 0); return over > 1 && over < OVER_M && high > level + 0.3 && level - this.space.ground.height(up) > 1.2;
  }
  private free(s: Visitor): void { const f = freeSpot(this.space, s); if (f.moved > 0) { s.eye = f.eye; s.v = [0, 0, 0]; s.on = s.rest = s.swims = false; s.lag = 0; } }

  go(eye: Vector3, ahead: Vector3, right: Vector3, w: Steps, puts: readonly Put[], share = 1): Vector3 | null {
    if (this.version !== this.on.version()) { this.version = this.on.version(); this.space.ground.forget(); if (this.who) this.who.rest = false; }
    if (this.space.puts !== puts) {
      this.space.puts = puts; const s = this.who;
      if (s) { s.rest = false; if (this.space.within(s.eye)) this.free(s); }
    }
    if (!this.who || !this.shown || len(sub(eye, this.shown)) > SAME_EYE_M) {
      if (!w.forward && !w.right && !w.up && this.aboard(eye)) { this.who = this.shown = this.sinks = null; return null; }
      this.who = this.begin(eye, ahead);
    }
    const s = this.who; s.ahead = unit(ahead); s.top = unit(cross(right, s.ahead));
    if (dot(s.top, eye) < 0) s.top = mul(s.top, -1);
    const hand = dot(cross(s.ahead, s.top), right) < 0 ? -1 : 1, was = viewOf(s);
    for (let n = Math.min(MOST, Math.max(1, Math.round(share))); n > 0; n--) step(
      this.world,
      s,
      wishOfSteps(w, hand)
    );
    let to = share < 1 ? between(was, viewOf(s), share).eye : viewOf(s).eye;
    if (this.sinks) {
      const q = this.sinks, k = Math.min(1, (q.s += share * STEP_SECONDS) / SINK_S);
      if (k < 1) to = along(to, upOf(s), q.fromM * (1 - k * k * (3 - 2 * k))); else this.sinks = null;
    }
    if (this.shown && len(sub(to, this.shown)) < 1e-5) return null;
    this.shown = [...to]; return to;
  }
}
