import { atOnce } from '../../../../core/workers/steps';
import { dearly, dearSteps } from '../../../../core/tape/dear';
import { eastNorth } from '../../../../core/physics/frames/stand';
import { atan2, cos, exp, hypot, pow, pow2, sin } from '../../../../core/math/det';
import { bellDraw, childOf, draw } from '../../../../core/random/chain';
import { direction } from '../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { InsideProfile } from '../../../cosmos/interiors/records';
import type { WorldState } from '../../../cosmos/interiors/past/record';
import { EDGE_ROW, PLATE_ROW, VENT_ROW, crustMaps, crustMapSteps, type CrustCauses, type CrustMaps } from '../../terrain/geology/index';
import { clamp, cross, dot, noise, smooth } from '../../terrain/noise';
import { ageSea, crustFields, plateHistory, type Age } from './crust-fields';
import type { Planet } from './record';
import { holdsSea } from '../wet';

const COARSE = 64;
export const CELLS_ACROSS = 128;
export interface CrustCause { seed: number; heat: number; grain: number; interior?: CrustCauses['interior']; ice?: boolean }
export interface Crust {
  n: number;
  h: Float32Array; thickKm: Float32Array; floorAge: Float32Array; built: Float32Array; heat: Float32Array; quakes: Float32Array;
  range: Float32Array; upliftIndex: Float32Array;
  edge: Uint8Array; speed: Float32Array; edgeKm: Float32Array; plate: Uint8Array;
  plates: Float32Array; vents: Float32Array; edges: Float32Array;
  ages: { n: number; list: Age[]; causes?: CrustCauses };
  start: Uint32Array; near: Uint32Array;
}
export const VENT_CELLS = 64;

// source: Turcotte and Schubert 2002 radiogenic decay (U-238, U-235, Th, K)
const glow = (gyr: number) => { const t = 4.5 - gyr; return .39 * pow2(t / 4.47) + .017 * pow2(t / .704) + .413 * pow2(t / 14) + .18 * pow2(t / 1.25); };
// source: Earth surface heat flow 0.092 W/m² scaled by gravity and radiogenic decay
export const heatOf = (p: Pick<Planet, 'gravity' | 'age'>) => .092 * p.gravity / 9.81 * glow(p.age);
export function iceBound(p: Planet, { zones }: Pick<InsideProfile, 'zones'>): boolean {
  const surface = zones.at(-1)?.matter;
  return (surface === 'ice-ih' || surface === 'high-pressure-ice') && !holdsSea(p);
}
export function crustCause(p: Planet, inside?: InsideProfile, dated?: WorldState): CrustCause {
  const seed = childOf(p.seed, 'land', 4);
  const grain = Number((.45 * pow(3 / .45, draw(seed, 'crust.grain'))).toPrecision(4));
  if (!inside) return { seed: seed % 1048576, heat: Number((heatOf(p) * exp(.12 * bellDraw(seed, 'crust.heat'))).toPrecision(4)), grain };
  const { surfaceFluxWm2, plateSpeedMmYr, volcanicFluxKm3Yr, tectonicRegime } = inside.heat;
  return {
    seed: seed % 1048576, grain, heat: dated?.heatWm2 ?? surfaceFluxWm2, ice: iceBound(p, inside),
    interior: {
      plateSpeedMmYr: dated?.plateSpeedMmYr ?? plateSpeedMmYr,
      volcanicFluxKm3Yr: dated?.magmaKm3Yr ?? volcanicFluxKm3Yr,
      heatPipe: (dated?.tectonics ?? tectonicRegime) === 'pipe-heat',
    },
  };
}

// source: Earth-scale plate pull speed in mm/yr (makers/land/terrain/geology/rust/src/landforms/plates.rs)
const PULL = 90;
function causesOf(p: Planet, radiusM: number): CrustCauses {
  const c: CrustCause = p.tectonics!;
  return {
    seed: c.seed, radiusM, gravity: p.gravity, age: p.age, heat: c.heat, warmth: p.warmth, swing: 45,
    sea: p.water, land: clamp(1.95 * (1 - p.water), .12, .85), grain: c.grain,
    rain: c.interior && !p.water ? 0 : 1, air: p.pressure / 1e5, pull: c.interior?.plateSpeedMmYr ?? PULL,
    ice: c.ice, interior: c.interior,
  };
}

function* unpack(m: CrustMaps, causes: CrustCauses): Generator<void, Crust> {
  const fields = yield* crustFields(m, causes.sea, causes);
  yield;
  return { ...fields, ...(yield* byCell(m.vents, causes.radiusM)) };
}

export function crustOf(p: Planet, radiusM: number, coarse = COARSE, fine = CELLS_ACROSS): Crust {
  const causes = causesOf(p, radiusM);
  const maps = dearly('crust', JSON.stringify([p, radiusM, coarse, fine]), () => crustMaps(causes, coarse, fine, 0));
  return atOnce(unpack(maps, causes));
}

export function* crustSteps(p: Planet, radiusM: number, coarse = COARSE, fine = CELLS_ACROSS): Generator<void, Crust> {
  const causes = causesOf(p, radiusM), work = crustMapSteps(causes, coarse, fine);
  try {
    const maps = yield* dearSteps('crust', JSON.stringify([p, radiusM, coarse, fine]), work);
    return yield* unpack(maps, causes);
  } finally {
    const iterator: Iterator<void> = work;
    iterator.return?.();
  }
}
export { EDGE_ROW, PLATE_ROW, VENT_ROW };

const wide = new WeakMap<Float32Array, Float32Array>();
export function smoothAt(t: Float32Array, n: number, d: Vector3, read: (t: Float32Array, n: number, d: Vector3) => number): number {
  const w = n + 3; let q = wide.get(t);
  if (!q) { q = new Float32Array(6 * w * w); for (let f = 0; f < 6; f++) for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) q[(f * w + j) * w + i] = i && j && i < w - 1 && j < w - 1 ? t[(f * (n + 1) + j - 1) * (n + 1) + i - 1]! : read(t, n, direction(f, 2 * (i - 1) / n - 1, 2 * (j - 1) / n - 1)); wide.set(t, q); }
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), u = (d[(a + 1) % 3]! / m + 1) * n / 2, v = (d[(a + 2) % 3]! / m + 1) * n / 2, i = Math.min(Math.floor(u), n - 1), j = Math.min(Math.floor(v), n - 1), s = u - i, r = v - j;
  let o = 0; for (let b = 0; b < 4; b++) { const k = (f * w + j + b) * w + i, g = r, wb = b === 0 ? ((-.5 * g + 1) * g - .5) * g : b === 1 ? (1.5 * g - 2.5) * g * g + 1 : b === 2 ? ((-1.5 * g + 2) * g + .5) * g : (.5 * g - .5) * g * g; if (wb) o += wb * (q[k]! * ((-.5 * s + 1) * s - .5) * s + q[k + 1]! * ((1.5 * s - 2.5) * s * s + 1) + q[k + 2]! * ((-1.5 * s + 2) * s + .5) * s + q[k + 3]! * (.5 * s - .5) * s * s); }
  return o;
}

const cellAt = (d: Vector3) => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), q = (v: number) => Math.min(VENT_CELLS - 1, Math.floor((v / m + 1) * VENT_CELLS / 2)); return ((2 * a + Number(d[a]! < 0)) * VENT_CELLS + q(d[(a + 2) % 3]!)) * VENT_CELLS + q(d[(a + 1) % 3]!); };
const FOOT = [1.15, 2, 0, 0];
function* byCell(vents: Float32Array, radiusM: number) {
  const cells = 6 * VENT_CELLS * VENT_CELLS;
  const start = new Uint32Array(cells + 1), last = new Int32Array(cells);
  const point: Vector3 = [0, 0, 0];
  function* visit(near?: Uint32Array) {
    last.fill(-1);
    for (let i = 0; i < vents.length / VENT_ROW; i++) {
      if (i && i % 32 === 0) yield;
      const o = i * VENT_ROW, reach = FOOT[vents[o + 5]!]! * vents[o + 6]! / radiusM;
      if (!reach) continue;
      const d: Vector3 = [vents[o]!, vents[o + 1]!, vents[o + 2]!], [east, north] = eastNorth(d);
      const k = Math.ceil(reach * VENT_CELLS * 1.5) + 1;
      for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) {
        for (let z = 0; z < 3; z++) point[z] = d[z]! + (east[z]! * a + north[z]! * b) * reach * 1.1 / k;
        const cell = cellAt(point);
        if (last[cell] === i) continue;
        last[cell] = i;
        if (near) near[start[cell + 1]!++] = i;
        else start[cell + 1]!++;
      }
    }
  }
  yield* visit();
  let count = 0;
  for (let i = 1; i <= cells; i++) {
    const row = start[i]!;
    start[i] = count;
    count += row;
  }
  const near = new Uint32Array(count);
  yield* visit(near);
  return { start, near };
}
type VentIndex = Pick<Crust, 'start' | 'near' | 'vents'>;

export function ventsAtScale(crust: VentIndex, texelM: number) {
  const cells = new Array<readonly number[]>(crust.start.length - 1);
  const empty: readonly number[] = [];
  return (direction: Vector3): readonly number[] => {
    const cell = cellAt(direction);
    if (crust.start[cell] === crust.start[cell + 1]) return empty;
    return cells[cell] ??= ventsNear(crust, [direction], texelM);
  };
}

export function ventsNear(c: VentIndex, places: Iterable<Vector3>, texelM: number): number[] { const ids = new Set<number>(); for (const d of places) { const k = cellAt(d); for (let i = c.start[k]!; i < c.start[k + 1]!; i++) ids.add(c.near[i]!); } return [...ids].filter(i => c.vents[i * VENT_ROW + 6]! > 1.2 * texelM).sort((a, b) => c.vents[b * VENT_ROW + 3]! - c.vents[a * VENT_ROW + 3]!); }

export function volcano(c: Crust, i: number, d: Vector3, radiusM: number, bare: number, texelM: number): number {
  const v = c.vents, o = i * VENT_ROW, r = v[o + 6]!, high = v[o + 7]!, age = v[o + 3]!, hot = v[o + 5] === 0, e = [d[0] - v[o]!, d[1] - v[o + 1]!, d[2] - v[o + 2]!], l = hypot(e[0]!, e[1]!, e[2]!), far = l * radiusM / r; if (far > FOOT[v[o + 5]!]! * 1.08) return bare;
  const show = smooth(1.2, 3, r / texelM); if (!show) return bare; const p = e.map(x => x / Math.max(l, 1e-9)), id = i * 31 + 7, lob = noise(p[0]! * 1.6, p[1]! * 1.6, p[2]! * 1.6, id), gul = noise(p[0]! * 9, p[1]! * 9, p[2]! * 9 + far * .7, id + 1), x = far * (1 + .1 * lob); let z: number;
  if (hot) { const y = Math.max(1 - x, 0), dome = y * (1.18 - .18 * y), pit = .1 * (smooth(.135, .115, x) * .6 + smooth(.08, .065, Math.abs(x - .03)) * .4); z = high * (1 - .3 * smooth(4, 60, age)) * (dome - (dome > 0 ? pit : 0)); }
  else { const y = Math.max(exp(-2.3 * x) - .1003, 0) / .8997 + .05 * smooth(1.9, 1, x), g = 1 - (.05 + .13 * smooth(.1, 1.5, age)) * (.5 + .8 * Math.abs(gul)) * smooth(0, .25, x); z = high * (y * g - .075 * smooth(.075, .03, x)); }
  if (z <= 0) return bare; const top = bare + show * z, sea = Math.max(bare, 0); return Math.max(bare, top > sea ? sea + (top - sea) * exp(-age / (hot ? 8 : 4)) : top);
}

export const plateNode = (n: number, d: Vector3): number => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!); return ((2 * a + Number(d[a]! < 0)) * (n + 1) + Math.round((d[(a + 2) % 3]! / m + 1) * n / 2)) * (n + 1) + Math.round((d[(a + 1) % 3]! / m + 1) * n / 2); };

export function plateVelocityMmYr(c: Crust, radiusM: number, d: Vector3): Vector3 {
  const o = c.plate[plateNode(c.n, d)]! * PLATE_ROW;
  const v = cross([c.plates[o]!, c.plates[o + 1]!, c.plates[o + 2]!], d);
  const km = radiusM / 1e3;
  return [v[0] * km, v[1] * km, v[2] * km];
}

export function plateMotionMmYr(c: Crust, radiusM: number, d: Vector3): [east: number, north: number] {
  const v = plateVelocityMmYr(c, radiusM, d);
  const [e, n] = eastNorth(d);
  return [dot(v, e), dot(v, n)];
}

export function atAge(c: Crust, d: Vector3, ago: number): { plate: number; h: number } {
  const { n } = c.ages, list = plateHistory(c); let k = 0; while (k + 1 < list.length && list[k + 1]!.ago >= ago) k++;
  const a = list[k]!, b = list[k + 1]; if (!b || a.ago - ago < 1e-6) { const i = plateNode(n, d); return { plate: a.plate[i]!, h: a.h[i]! - ageSea(a) }; }
  const s = (a.ago - ago) / (a.ago - b.ago); let best = { plate: -1, h: -Infinity };
  const seaA = ageSea(a), seaB = ageSea(b), sea = seaA + (seaB - seaA) * s;
  for (let q = 0; q < a.turn.length / 9; q++) {
    const A = a.turn, B = b.turn, o = 9 * q, D = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => B[o + 3 * i]! * A[o + 3 * j]! + B[o + 3 * i + 1]! * A[o + 3 * j + 1]! + B[o + 3 * i + 2]! * A[o + 3 * j + 2]!)), x = [D[7]! - D[5]!, D[2]! - D[6]!, D[3]! - D[1]!], l = hypot(x[0]!, x[1]!, x[2]!), angle = atan2(l, D[0]! + D[4]! + D[8]! - 1);
    const t = angle > .6 ? 0 : -angle * s, u = l > 1e-9 ? x.map(v => v / l) : [0, 0, 1], C = cos(t), S = sin(t), f = (u[0]! * d[0] + u[1]! * d[1] + u[2]! * d[2]) * (1 - C), w = [u[1]! * d[2] - u[2]! * d[1], u[2]! * d[0] - u[0]! * d[2], u[0]! * d[1] - u[1]! * d[0]];
    const turned = (v: 0 | 1 | 2) => d[v] * C + w[v]! * S + u[v]! * f, i = plateNode(n, [turned(0), turned(1), turned(2)]); if (a.plate[i] !== q) continue;
    const h = a.h[i]! - sea; if (h > best.h) best = { plate: q, h };
  }
  if (best.plate < 0) { const i = plateNode(n, d); best = { plate: b.plate[i]!, h: b.h[i]! - seaB }; }
  return best;
}
