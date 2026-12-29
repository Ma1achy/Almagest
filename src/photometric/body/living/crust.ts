/**
 * The large shapes of a generated wet world, from the history of its crust: plates that part, meet and slide, drawn by what sinks at their edges (land-makers/geology, plates.rs and crust.rs).
 * Chains stand where plates meet or met, the sea floor lies lower the older it is, volcanoes stand over sinking plates, in rifts and on the trails of hot spots. The planet's record says
 * whether it has such a crust; without one its shapes are those of globe.ts `large`. Made in a worker, with the slow map.
 */
import { bellDraw, childOf, draw } from '../../../core/chain';
import { CRUST, EDGE_ROW, PLATE_ROW, VENT_ROW, crustMaps } from '../../../land-makers/geology/index';
import { direction } from '../land/cube';
import { clamp, noise, sat, smooth } from '../land/noise';
import type { V3 } from '../light';
import type { Planet } from './record';

/** Cells of the plates across a face of the cube, and nodes of what is read from them; steps of 4 million years between the earlier times that are kept. */
const COARSE = 64, EVERY = 10;
export const CELLS_ACROSS = 128;
/** What the planet's record says of it. `heat`: W/m2 from below; `grain`: how finely its first land was cut, from one great land (.45) to many (3). */
export interface CrustCause { seed: number; heat: number; grain: number }
export interface Crust {
  /** Cells across a face; the nodes lie as those of globe.ts, so that its `readAt` reads these. */ n: number;
  /** m over the sea; km; million years, -1 where there is no sea floor; million years since the ground was last folded; W/m2; shocks of magnitude 5 and more a year on 10,000 km2. */
  h: Float32Array; thickKm: Float32Array; floorAge: Float32Array; built: Float32Array; heat: Float32Array; quakes: Float32Array;
  /** 0 to 1: where ranges stand, sharp while they are built and lower after. */ range: Float32Array;
  /** Of the nearest edge: 0 none, 1 parting, 2 meeting, 3 sliding; mm a year; km to it. Plates by number: read at the nearest node, never between. */ edge: Uint8Array; speed: Float32Array; edgeKm: Float32Array; plate: Uint8Array;
  /** PLATE_ROW, VENT_ROW and EDGE_ROW numbers each, as core/src/crust.rs lists them. */ plates: Float32Array; vents: Float32Array; edges: Float32Array;
  /** Earlier times, the oldest first: plate and height, m, by the nodes of a cube of `n` cells across. */ ages: { n: number; list: Age[] };
  /** Volcanoes by cells of a cube with VENT_CELLS across a face: where each cell's list starts, and the lists. */ start: Uint32Array; near: Uint32Array;
}
export const VENT_CELLS = 64;
/** One earlier time. `turn`: how each plate is turned from its own frame, 9 numbers by rows. Heights are without the sea's level; `sea` is it. */
export interface Age { ago: number; turn: Float32Array; plate: Uint8Array; h: Float32Array; sea: number }

/** Heat that rock makes, against today's Earth: uranium 238 and 235, thorium, potassium, by their half-lives (Turcotte and Schubert 2002; shares from memory). */
const glow = (gyr: number) => { const t = 4.5 - gyr; return .39 * 2 ** (t / 4.47) + .017 * 2 ** (t / .704) + .413 * 2 ** (t / 14) + .18 * 2 ** (t / 1.25); };
/** From its mass over its surface, which goes as its gravity, and its age. The Earth gives .092 W/m2. */
export const heatOf = (p: Pick<Planet, 'gravity' | 'age'>) => .092 * p.gravity / 9.81 * glow(p.age);
/** The crust that a seed gives a world. */
export function crustCause(p: Planet): CrustCause { const seed = childOf(p.seed, 'land', 4); return { seed: seed % 1048576, heat: Number((heatOf(p) * Math.exp(.12 * bellDraw(seed, 'crust.heat'))).toPrecision(4)), grain: Number((.45 * (3 / .45) ** draw(seed, 'crust.grain')).toPrecision(4)) }; }

/** Plates at the Earth's heat and size, mm a year. */
const PULL = 90;
export function crustOf(p: Planet, radiusM: number): Crust {
  // Some of the first land is lost where lands collide: it starts with more than will stand above the sea. On an Earth, .6 of the surface to begin with leaves some .45 with thick crust and .3 dry.
  const c = p.crust!, m = crustMaps({ seed: c.seed, radiusM, gravity: p.gravity, age: p.age, heat: c.heat, warmth: p.warmth, swing: 45, sea: p.water, land: clamp(1.95 * (1 - p.water), .12, .85), grain: c.grain, rain: 1, air: p.pressure / 1e5, pull: PULL }, COARSE, CELLS_ACROSS, EVERY);
  const all = m.nodes.length / CRUST.all, take = (k: number) => Float32Array.from({ length: all }, (_, i) => m.nodes[i * CRUST.all + k]!), whole = (k: number) => Uint8Array.from({ length: all }, (_, i) => m.nodes[i * CRUST.all + k]!), up = take(CRUST.uplift);
  const w = COARSE + 1, cells = 6 * w * w, np = m.plates.length / PLATE_ROW, one = 1 + 9 * np + 2 * cells, list = Array.from({ length: m.ages.length / one }, (_, k): Age => {
    const a = m.ages.subarray(k * one, (k + 1) * one), b = a.subarray(1 + 9 * np), h = Float32Array.from({ length: cells }, (_, i) => b[2 * i + 1]!), by = h.slice().sort();
    // As much of the ball lies under the sea as does now.
    return { ago: a[0]!, turn: a.slice(1, 1 + 9 * np), plate: Uint8Array.from({ length: cells }, (_, i) => b[2 * i]!), h, sea: by[Math.min(cells - 1, Math.floor(p.water * cells))]! };
  });
  return { n: CELLS_ACROSS, h: take(CRUST.h), thickKm: take(CRUST.thickKm), floorAge: take(CRUST.floorAge), built: take(CRUST.built), heat: take(CRUST.heat), quakes: take(CRUST.quakes), range: up.map(u => sat((u - 6) / 75) ** .8), edge: whole(CRUST.edge), speed: take(CRUST.speed), edgeKm: take(CRUST.edgeKm), plate: whole(CRUST.plate), plates: m.plates, vents: m.vents, edges: m.edges, ages: { n: COARSE, list }, ...byCell(m.vents, radiusM) };
}
export { EDGE_ROW, PLATE_ROW, VENT_ROW };

/** Between the nodes without a crease, over the edges of the faces too: each face is held with one more row all round it. */
const wide = new WeakMap<Float32Array, Float32Array>();
export function smoothAt(t: Float32Array, n: number, d: V3, read: (t: Float32Array, n: number, d: V3) => number): number {
  const w = n + 3; let q = wide.get(t);
  if (!q) { q = new Float32Array(6 * w * w); for (let f = 0; f < 6; f++) for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) q[(f * w + j) * w + i] = i && j && i < w - 1 && j < w - 1 ? t[(f * (n + 1) + j - 1) * (n + 1) + i - 1]! : read(t, n, direction(f, 2 * (i - 1) / n - 1, 2 * (j - 1) / n - 1)); wide.set(t, q); }
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), u = (d[(a + 1) % 3]! / m + 1) * n / 2, v = (d[(a + 2) % 3]! / m + 1) * n / 2, i = Math.min(Math.floor(u), n - 1), j = Math.min(Math.floor(v), n - 1), s = u - i, r = v - j;
  let o = 0; for (let b = 0; b < 4; b++) { const k = (f * w + j + b) * w + i, g = r, wb = b === 0 ? ((-.5 * g + 1) * g - .5) * g : b === 1 ? (1.5 * g - 2.5) * g * g + 1 : b === 2 ? ((-1.5 * g + 2) * g + .5) * g : (.5 * g - .5) * g * g; if (wb) o += wb * (q[k]! * ((-.5 * s + 1) * s - .5) * s + q[k + 1]! * ((1.5 * s - 2.5) * s * s + 1) + q[k + 2]! * ((-1.5 * s + 2) * s + .5) * s + q[k + 3]! * (.5 * s - .5) * s * s); }
  return o;
}

const cellAt = (d: V3) => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), q = (v: number) => Math.min(VENT_CELLS - 1, Math.floor((v / m + 1) * VENT_CELLS / 2)); return ((2 * a + Number(d[a]! < 0)) * VENT_CELLS + q(d[(a + 2) % 3]!)) * VENT_CELLS + q(d[(a + 1) % 3]!); };
/** How far from its middle a volcano shapes the ground, in radii of its foot. */
const FOOT = [1.15, 2, 0, 0];
function byCell(vents: Float32Array, radiusM: number): { start: Uint32Array; near: Uint32Array } {
  const cells: number[][] = Array.from({ length: 6 * VENT_CELLS ** 2 }, () => []);
  for (let i = 0; i < vents.length / VENT_ROW; i++) {
    const o = i * VENT_ROW, reach = FOOT[vents[o + 5]!]! * vents[o + 6]! / radiusM; if (!reach) continue;
    const d: V3 = [vents[o]!, vents[o + 1]!, vents[o + 2]!], l = Math.hypot(d[0], d[1]), e: V3 = l > 1e-6 ? [-d[1] / l, d[0] / l, 0] : [0, 1, 0], n: V3 = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], k = Math.ceil(reach * VENT_CELLS * 1.5) + 1;
    for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) { const p: V3 = [0, 1, 2].map(z => d[z]! + (e[z]! * a + n[z]! * b) * reach * 1.1 / k) as V3, c = cells[cellAt(p)]!; if (c[c.length - 1] !== i && !c.includes(i)) c.push(i); }
  }
  const start = new Uint32Array(cells.length + 1), near: number[] = []; cells.forEach((c, k) => { start[k] = near.length; near.push(...c); }); start[cells.length] = near.length;
  return { start, near: Uint32Array.from(near) };
}
/** Volcanoes that may shape a sheet with these places on it, the oldest first; those that its texels cannot show are left out. */
export function ventsNear(c: Crust, places: Iterable<V3>, texelM: number): number[] { const ids = new Set<number>(); for (const d of places) { const k = cellAt(d); for (let i = c.start[k]!; i < c.start[k + 1]!; i++) ids.add(c.near[i]!); } return [...ids].filter(i => c.vents[i * VENT_ROW + 6]! > 1.2 * texelM).sort((a, b) => c.vents[b * VENT_ROW + 3]! - c.vents[a * VENT_ROW + 3]!); }

/**
 * The ground `bare` with a volcano on it, m: the shapes of planet-geology (globe.rs `lay`). Over a sinking plate or in a rift ash and lava in turn, steep at the top and flat at the foot, with
 * gullies; over a hot spot a shield, with a pit. Rain wears down what stands over the sea: the cones within some 4 million years, the wide shields within 8. The shields sink with their floor besides.
 */
export function volcano(c: Crust, i: number, d: V3, radiusM: number, bare: number, texelM: number): number {
  const v = c.vents, o = i * VENT_ROW, r = v[o + 6]!, high = v[o + 7]!, age = v[o + 3]!, hot = v[o + 5] === 0, e = [d[0] - v[o]!, d[1] - v[o + 1]!, d[2] - v[o + 2]!], l = Math.hypot(e[0]!, e[1]!, e[2]!), far = l * radiusM / r; if (far > FOOT[v[o + 5]!]! * 1.08) return bare;
  const show = smooth(1.2, 3, r / texelM); if (!show) return bare; const p = e.map(x => x / Math.max(l, 1e-9)), id = i * 31 + 7, lob = noise(p[0]! * 1.6, p[1]! * 1.6, p[2]! * 1.6, id), gul = noise(p[0]! * 9, p[1]! * 9, p[2]! * 9 + far * .7, id + 1), x = far * (1 + .1 * lob); let z: number;
  if (hot) { const y = Math.max(1 - x, 0), dome = y * (1.18 - .18 * y), pit = .1 * (smooth(.135, .115, x) * .6 + smooth(.08, .065, Math.abs(x - .03)) * .4); z = high * (1 - .3 * smooth(4, 60, age)) * (dome - (dome > 0 ? pit : 0)); }
  else { const y = Math.max(Math.exp(-2.3 * x) - .1003, 0) / .8997 + .05 * smooth(1.9, 1, x), g = 1 - (.05 + .13 * smooth(.1, 1.5, age)) * (.5 + .8 * Math.abs(gul)) * smooth(0, .25, x); z = high * (y * g - .075 * smooth(.075, .03, x)); }
  if (z <= 0) return bare; const top = bare + show * z, sea = Math.max(bare, 0); return Math.max(bare, top > sea ? sea + (top - sea) * Math.exp(-age / (hot ? 8 : 4)) : top);
}

/** The nearest node of a cube with `n` cells across a face. */
export const plateNode = (n: number, d: V3): number => { const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!); return ((2 * a + Number(d[a]! < 0)) * (n + 1) + Math.round((d[(a + 2) % 3]! / m + 1) * n / 2)) * (n + 1) + Math.round((d[(a + 1) % 3]! / m + 1) * n / 2); };
/** Plate and height over the sea at a place so many million years ago. Between two times that are kept every plate is carried on from the one before by the turn it makes until the next: lands move, they do not melt into one another. */
export function atAge(c: Crust, d: V3, ago: number): { plate: number; h: number } {
  const { n, list } = c.ages; let k = 0; while (k + 1 < list.length && list[k + 1]!.ago >= ago) k++;
  const a = list[k]!, b = list[k + 1]; if (!b || a.ago - ago < 1e-6) { const i = plateNode(n, d); return { plate: a.plate[i]!, h: a.h[i]! - a.sea }; }
  const s = (a.ago - ago) / (a.ago - b.ago); let best = { plate: -1, h: -Infinity };
  for (let q = 0; q < a.turn.length / 9; q++) {
    // The turn from one time to the next, D = B A', on the ball's axes, about its axis by a share of its angle; its way back from d.
    const A = a.turn, B = b.turn, o = 9 * q, D = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => B[o + 3 * i]! * A[o + 3 * j]! + B[o + 3 * i + 1]! * A[o + 3 * j + 1]! + B[o + 3 * i + 2]! * A[o + 3 * j + 2]!)), x = [D[7]! - D[5]!, D[2]! - D[6]!, D[3]! - D[1]!], l = Math.hypot(x[0]!, x[1]!, x[2]!), angle = Math.atan2(l, D[0]! + D[4]! + D[8]! - 1);
    // A plate that tore and gave its number to another has no turn between the two.
    const t = angle > .6 ? 0 : -angle * s, u = l > 1e-9 ? x.map(v => v / l) : [0, 0, 1], C = Math.cos(t), S = Math.sin(t), f = (u[0]! * d[0] + u[1]! * d[1] + u[2]! * d[2]) * (1 - C), w = [u[1]! * d[2] - u[2]! * d[1], u[2]! * d[0] - u[0]! * d[2], u[0]! * d[1] - u[1]! * d[0]];
    const i = plateNode(n, [0, 1, 2].map(v => d[v]! * C + w[v]! * S + u[v]! * f) as unknown as V3); if (a.plate[i] !== q) continue;
    const h = a.h[i]! - (a.sea + (b.sea - a.sea) * s); if (h > best.h) best = { plate: q, h };
  }
  // Where plates have parted since: new floor, of the plate that lies there next.
  if (best.plate < 0) { const i = plateNode(n, d); best = { plate: b.plate[i]!, h: b.h[i]! - b.sea }; }
  return best;
}
