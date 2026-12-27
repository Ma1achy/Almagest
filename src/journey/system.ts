import { broken } from '../core/result';
import { cos, sin } from '../universe/det';
import { rate, phase, type Moment } from '../universe/time/clock';
import { anomaly, atAnomaly, axes, type State } from './orbits/conic';
import { add, across, cross, len, scale, TAU, unit, type Vector3 } from './orbits/vec';

export interface Orbit { a: number; e: number; inc: number; node: number; peri: number;   turn: number; /** s */ period: number }
export interface Ring { name: string; inner: number; outer: number;   tau: number }
export interface Air { /** Height where it is thinner than anything we draw, m. */ top: number; /** m */ scale: number; /** At the ground, kg/m3. */ density: number }
export interface World {
  id: string; name: string;
  kind: 'star' | 'planet' | 'giant' | 'moon' | 'middle';
  parent: string | null;
  orbit?: Orbit;
  share?: number;
  mu: number; radius: number;
  reach: number;
  pole: Vector3; /** s; negative turns backwards. */ day?: number; dayTurn?: number;
  air?: Air; rings?: Ring[];
  /** Highest ground above the radius, m. */ relief?: number;
    light?: number;
  aurora?: boolean; storm?: { lat: number; lon: number; size: number; name: string };
}
export class System {
  readonly worlds: Map<string, World>;
  private readonly rail = new Map<string, { ax: [Vector3, Vector3, Vector3]; at0: number; mu: number; q: number }>();
  constructor(list: World[], readonly start: Moment = 0n) {
    this.worlds = new Map(list.map(w => [w.id, w]));
    for (const w of list) if (w.orbit) {
      const o = w.orbit, n = TAU / o.period;
      this.rail.set(w.id, { ax: axes(o), at0: (phase(start, rate(o.period)) + o.turn) % 1, mu: n * n * o.a * o.a * o.a, q: o.a * (1 - o.e) });
    }
  }
  get(id: string): World { const w = this.worlds.get(id); if (!w) broken(`No world ${id}`, RangeError); return w; }
  local(id: string, t: number): State {
    const w = this.get(id), o = w.orbit, l = this.rail.get(id);
    if (!o || !l) return { r: [0, 0, 0], v: [0, 0, 0] };
    let p = l.at0 + t / o.period; p -= Math.round(p);
    const s = atAnomaly({ mu: l.mu, q: l.q, e: o.e, inc: 0, node: 0, peri: 0, tp: 0 }, anomaly(l.mu, l.q, o.e, p * o.period), l.ax), k = w.share ?? 1;
    return { r: scale(s.r, k), v: scale(s.v, k) };
  }
  chain(id: string): string[] { const out = [id]; for (let w = this.get(id); w.parent !== null; w = this.get(w.parent)) out.push(w.parent); return out; }
  common(a: string, b: string): string { const c = new Set(this.chain(a)); for (const id of this.chain(b)) if (c.has(id)) return id; broken('Two systems', RangeError); }
  from(a: string, b: string, t: number): State {
    if (a === b) return { r: [0, 0, 0], v: [0, 0, 0] };
    const top = this.common(a, b); let r: Vector3 = [0, 0, 0], v: Vector3 = [0, 0, 0];
    for (let id = b; id !== top; id = this.get(id).parent!) { const s = this.local(id, t); r = add(r, s.r); v = add(v, s.v); }
    for (let id = a; id !== top; id = this.get(id).parent!) { const s = this.local(id, t); r = add(r, s.r, -1); v = add(v, s.v, -1); }
    return { r, v };
  }
  stars() { return [...this.worlds.values()].filter(w => w.kind === 'star'); }
  ground(id: string, t: number): { x: Vector3; y: Vector3; z: Vector3; w: Vector3 } {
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
  clear(id: string, air = true) { const w = this.get(id); return w.radius + Math.max(w.relief ?? 0, air ? w.air?.top ?? 0 : 0); }
}
export const distance = (sys: System, a: string, b: string, t: number) => len(sys.from(a, b, t).r);
