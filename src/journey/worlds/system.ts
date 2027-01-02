import { broken } from '../../core/result';
import { datumBoundsM, figureRiseM, type Datum } from '../../makers/land/planet-sites/land/ground/datum';
import { cos, sin } from '../../core/math/det';
import { rate, phase, type Moment, type Rate } from '../../universe/time/clock';
import { stateAtTurn } from '../../core/physics/orbits/ellipse';
import { axes, type State } from '../../core/physics/orbits/conic';
import { add, across, cross, scale, TAU, unit, type Vector3 } from '../../core/math/vec';

type Metres = number;
type Seconds = number;
type Radians = number;
type KgPerM3 = number;

export interface Orbit { a: Metres; e: number; inc: Radians; node: Radians; peri: Radians; turn: number; period: Seconds }
export interface Ring { name: string; inner: Metres; outer: Metres; tau: number }
export interface Air { top: Metres; scale: Metres; density: KgPerM3 }
export interface World {
  id: string;
  name: string;
  kind: 'star' | 'planet' | 'giant' | 'moon' | 'middle';
  parent: string | null;
  orbit?: Orbit;
  share?: number;
  mu: number;
  radius: Metres;
  reach: Metres;
  pole: Vector3;
  day?: Seconds;
  dayTurn?: number;
  air?: Air;
  rings?: Ring[];
  relief?: Metres;
  datum?: Datum;
  light?: number;
  aurora?: boolean;
  storm?: { lat: Radians; lon: Radians; size: number; name: string };
}
export class System {
  readonly worlds: Map<string, World>;
  private readonly rail = new Map<string, { ax: [Vector3, Vector3, Vector3]; at0: number; rate: Rate }>();
  constructor(list: World[], readonly start: Moment = 0n) {
    this.worlds = new Map(list.map(w => [w.id, w]));
    for (const w of list) if (w.orbit) {
      const o = w.orbit;
      const turns = rate(o.period);
      this.rail.set(w.id, { ax: axes(o), at0: (phase(start, turns) + o.turn) % 1, rate: turns });
    }
  }
  get(id: string): World { const w = this.worlds.get(id); if (!w) broken(`No world ${id}`, RangeError); return w; }
  local(id: string, t: Seconds | Moment): State {
    const w = this.get(id), o = w.orbit, l = this.rail.get(id);
    if (!o || !l) return { r: [0, 0, 0], v: [0, 0, 0] };
    const turn = typeof t === 'bigint' ? phase(this.start + t, l.rate) + o.turn : l.at0 + t / o.period;
    const s = stateAtTurn(o, turn, o.period, l.ax), k = w.share ?? 1;
    return { r: scale(s.r, k), v: scale(s.v, k) };
  }
  chain(id: string): string[] { const out = [id]; for (let w = this.get(id); w.parent !== null; w = this.get(w.parent)) out.push(w.parent); return out; }
  common(a: string, b: string): string { const c = new Set(this.chain(a)); for (const id of this.chain(b)) if (c.has(id)) return id; broken('Two systems', RangeError); }
  from(a: string, b: string, t: Seconds | Moment): State {
    if (a === b) return { r: [0, 0, 0], v: [0, 0, 0] };
    const top = this.common(a, b); let r: Vector3 = [0, 0, 0], v: Vector3 = [0, 0, 0];
    for (let id = b; id !== top; id = this.get(id).parent!) { const s = this.local(id, t); r = add(r, s.r); v = add(v, s.v); }
    for (let id = a; id !== top; id = this.get(id).parent!) { const s = this.local(id, t); r = add(r, s.r, -1); v = add(v, s.v, -1); }
    return { r, v };
  }
  stars() { return [...this.worlds.values()].filter(w => w.kind === 'star'); }
  ground(id: string, t: Seconds | Moment): { x: Vector3; y: Vector3; z: Vector3; w: Vector3 } {
    const b = this.get(id), z = unit(b.pole), x0 = across(z), y0 = cross(z, x0), day = b.day ?? Infinity;
    const spins = rate(day), turn = (b.dayTurn ?? 0) + (typeof t === 'bigint' ? phase(this.start + t, spins) : phase(this.start, spins) + t / day);
    const c = cos(turn * TAU), s = sin(turn * TAU);
    const x = add(scale(x0, c), y0, s);
    return { x, y: cross(z, x), z, w: scale(z, TAU / day) };
  }
  spot(id: string, latRad: Radians, lonRad: Radians, heightM: Metres, tS: Seconds): State {
    const g = this.ground(id, tS), R = this.get(id).radius + heightM, c = cos(latRad);
    const r = add(add(scale(g.x, R * c * cos(lonRad)), g.y, R * c * sin(lonRad)), g.z, R * sin(latRad));
    return { r, v: cross(g.w, r) };
  }
  riseM(id: string, direction: Vector3): Metres { const w = this.get(id); return figureRiseM(w.datum, w.radius, direction); }
  farthestM(id: string): Metres { const w = this.get(id); return w.datum ? datumBoundsM(w.datum).high : w.radius; }
  clear(id: string, air = true) { const w = this.get(id); return this.farthestM(id) + Math.max(w.relief ?? 0, air ? w.air?.top ?? 0 : 0); }
}
