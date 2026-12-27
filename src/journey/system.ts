// The worlds a journey moves among: fixed ellipses, pure functions of time (docs/modules.md 4.3). This is the least a journey
// needs to know of the star system record; `kinds/system` can hand it over as it is.
import { cos, sin } from '../universe/det';
import { rate, phase, type Moment } from '../universe/time/clock';
import { anomaly, atAnomaly, axes, type State } from './orbits/conic';
import { add, across, cross, len, scale, TAU, unit, type V3 } from './orbits/vec';

export interface Orbit { a: number; e: number; inc: number; node: number; peri: number; /** Share of a turn done at the clock's zero. */ turn: number; /** s */ period: number }
export interface Ring { name: string; inner: number; outer: number; /** Depth seen straight down; under .02 counts as a gap. */ tau: number }
export interface Air { /** Height where it is thinner than anything we draw, m. */ top: number; /** m */ scale: number; /** At the ground, kg/m3. */ density: number }
export interface World {
  id: string; name: string;
  kind: 'star' | 'planet' | 'giant' | 'moon' | 'middle';
  /** The frame it moves in; null for the root. */
  parent: string | null;
  orbit?: Orbit;
  /** What part of the orbit's line belongs to this one: 1 round a fixed parent, m2/(m1+m2) with its sign in a pair round a middle. */
  share?: number;
  mu: number; radius: number;
  /** Reach of its own pull, m (Laplace's sphere, or a share of the distance in a pair of like masses). */
  reach: number;
  pole: V3; /** s; negative turns backwards. */ day?: number; dayTurn?: number;
  air?: Air; rings?: Ring[];
  /** Highest ground above the radius, m. */ relief?: number;
  /** Watts, for stars. */ light?: number;
  /** What it is known for, for the choice of views. */
  aurora?: boolean; storm?: { lat: number; lon: number; size: number; name: string };
}
/** The worlds at one start moment. Journey time runs in doubles from there: a year is good to 4 nanoseconds. */
export class System {
  readonly worlds: Map<string, World>;
  private readonly rail = new Map<string, { ax: [V3, V3, V3]; at0: number; mu: number; q: number }>();
  constructor(list: World[], readonly start: Moment = 0n) {
    this.worlds = new Map(list.map(w => [w.id, w]));
    for (const w of list) if (w.orbit) {
      const o = w.orbit, n = TAU / o.period;
      this.rail.set(w.id, { ax: axes(o), at0: (phase(start, rate(o.period)) + o.turn) % 1, mu: n * n * o.a * o.a * o.a, q: o.a * (1 - o.e) });
    }
  }
  get(id: string): World { const w = this.worlds.get(id); if (!w) throw new RangeError(`No world ${id}`); return w; }
  /** Place and speed in the parent's frame. */
  local(id: string, t: number): State {
    const w = this.get(id), o = w.orbit, l = this.rail.get(id);
    if (!o || !l) return { r: [0, 0, 0], v: [0, 0, 0] };
    let p = l.at0 + t / o.period; p -= Math.round(p);
    const s = atAnomaly({ mu: l.mu, q: l.q, e: o.e, inc: 0, node: 0, peri: 0, tp: 0 }, anomaly(l.mu, l.q, o.e, p * o.period), l.ax), k = w.share ?? 1;
    return { r: scale(s.r, k), v: scale(s.v, k) };
  }
  chain(id: string): string[] { const out = [id]; for (let w = this.get(id); w.parent !== null; w = this.get(w.parent)) out.push(w.parent); return out; }
  /** The smallest frame that holds both. */
  common(a: string, b: string): string { const c = new Set(this.chain(a)); for (const id of this.chain(b)) if (c.has(id)) return id; throw new RangeError('Two systems'); }
  /** Place and speed of world b seen from the middle of world a: summed only up to the frame they share, so near things stay exact. */
  from(a: string, b: string, t: number): State {
    if (a === b) return { r: [0, 0, 0], v: [0, 0, 0] };
    const top = this.common(a, b); let r: V3 = [0, 0, 0], v: V3 = [0, 0, 0];
    for (let id = b; id !== top; id = this.get(id).parent!) { const s = this.local(id, t); r = add(r, s.r); v = add(v, s.v); }
    for (let id = a; id !== top; id = this.get(id).parent!) { const s = this.local(id, t); r = add(r, s.r, -1); v = add(v, s.v, -1); }
    return { r, v };
  }
  /** Worlds that shine. */
  stars() { return [...this.worlds.values()].filter(w => w.kind === 'star'); }
  /** The turning ground: x to noon meridian at dayTurn 0, z the pole, and the turning speed as a vector. */
  ground(id: string, t: number): { x: V3; y: V3; z: V3; w: V3 } {
    const b = this.get(id), z = unit(b.pole), x0 = across(z), y0 = cross(z, x0), day = b.day ?? Infinity;
    const turn = day === Infinity ? b.dayTurn ?? 0 : phase(this.start, rate(day)) + (b.dayTurn ?? 0) + t / day, c = cos(turn * TAU), s = sin(turn * TAU);
    const x = add(scale(x0, c), y0, s);
    return { x, y: cross(z, x), z, w: scale(z, TAU / day) };
  }
  /** A place on (or over) the ground, latitude and longitude in radians, height in m, in the world's own frame. */
  spot(id: string, lat: number, lon: number, height: number, t: number): State {
    const g = this.ground(id, t), R = this.get(id).radius + height, c = cos(lat);
    const r = add(add(scale(g.x, R * c * cos(lon)), g.y, R * c * sin(lon)), g.z, R * sin(lat));
    return { r, v: cross(g.w, r) };
  }
  /** Lowest height above the middle that is clear of ground (and air, unless it is wanted). */
  clear(id: string, air = true) { const w = this.get(id); return w.radius + Math.max(w.relief ?? 0, air ? w.air?.top ?? 0 : 0); }
}
export const distance = (sys: System, a: string, b: string, t: number) => len(sys.from(a, b, t).r);
