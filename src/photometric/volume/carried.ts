/**
 * Gas and stars carried off their disc (docs/ports/port-galaxies.md): tails, bridges and streams of a merger, the wake of a
 * galaxy in a wind. One field for every cause: a galaxy hands in the map that takes its disc to where it is now
 * (DeformationMap), and the disc's own gas maps are read at the place each point of the picture came from.
 *
 * The map is never inverted: torn gas has no smooth inverse (physics/spectrum/DESIGN.md section 15). Parcels of the disc go
 * forward through it once, and each leaves its linearised place of origin on the texels round its new place. A texel holds
 * where the gas there came from and how much thinner it has become, or, where strands from many places meet, only how much
 * there is. The texels hang as bricks on the nodes of the scene's one octree, in the texture of small 3d tiles (tiles.ts).
 * The reader is shaders/photometric/volume/carried.wgsl.
 */
import type { DeformationMap, MapSample } from '../scene/deformation';
import { KAPPA_D } from '../physics/gas/metallicity';
import { atomicColumn, molecularColumn } from '../physics/gas/profiles';
import { radialPair } from '../physics/gas/gas-field';
import { SCENE_RD } from '../physics/units';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { f32ToF16Bits } from '../types';
import { vtCellSize } from './lattice';
import type { VtPlace } from './placement';

/** Texels of a brick a side, and with one more each way so that a filtered read stays inside. */
export const CARRY_CELLS = 8, CARRY_STORED = CARRY_CELLS + 2;
/** The one setting that bounds the cost: bricks a scene may hold. Past it the texels are twice as wide. 16 KB a brick. */
export const CARRY_MOST = 2048;
/** Bricks along x and y of the tile texture; each is two blocks side by side in x (origin, then density). */
export const CARRY_GRID = [8, 16] as const;
/** How far off the sheet, in texels, a parcel still says where it came from. Both ends of a thin layer must lie inside. */
const REACH = 3;
/** Thinnest and most crowded a sheet may get: a fold is a line without thickness, and a cell of the map is not. */
const LEAST_AREA = .15;
/** Parcels across one cell of the grid of map calls, at most: a cell torn wider than this is drawn thinner than it is. */
const MOST_ACROSS = 40;

export interface CarrySource {
  map: Pick<DeformationMap, 'map'>;
  place: VtPlace;
  /** Radius the disc is followed to (canonical units). */
  radius: number;
  /** Mean dust column (tau_V) and star light per area (any unit) at a canonical radius. */
  gas(r: number): number;
  stars(r: number): number;
}
export interface CarriedField {
  /** Octree level of the nodes that hold bricks. */
  level: number;
  /** Edge of those nodes (local units). */
  edge: number;
  /** Lattice cell of each brick, xyz. */
  cells: Int32Array;
  /** CARRY_STORED^3 texels of two rgba16float blocks a brick, x fastest: [origin xyz times c, c], [thinning, loose gas, loose stars, share of the stars still in the sheet]. */
  texels: Uint16Array<ArrayBuffer>;
  /** Box that holds every brick (local units). */
  lo: [number, number, number]; hi: [number, number, number];
  /** Only gas and young stars were carried: the older stars are where they were (a wind). */
  starsStay: boolean;
  /** Share of the gas the encounter has left (stars were made of the rest). */
  left: number;
  /** Of all gas: laid down over given, and the share that is in one sheet. */
  kept: number; single: number;
}

const CH = 9;
/** Smooth step from 1 to 0 between a and b. */
const falls = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return 1 - t * t * (3 - 2 * t); };

/** The finest level whose bricks stay under `most`. */
export function carry(src: CarrySource, most: number = CARRY_MOST, finest = 2): CarriedField | null {
  let level = 0, out = lay(src, level, most);
  // A sheet needs about four times the bricks a level down.
  while (out && level < finest && 3.6 * out.cells.length / 3 <= most) {
    const next = lay(src, level + 1, most);
    if (!next) break;
    out = next; level++;
  }
  for (; !out && level > -6;) out = lay(src, --level, most);
  return out;
}

function lay(src: CarrySource, level: number, most: number): CarriedField | null {
  const { map, place, radius } = src, edge = vtCellSize(level), h = edge / CARRY_CELLS, N = CARRY_CELLS;
  const nR = 96, nF = 192, R = place.rotation, c = place.centre, inv = 1 / place.scale;
  const out: MapSample = { x: [0, 0, 0], J: new Float64Array(9), stretch: 1, unbound: false };
  const at = (px: number, py: number, to: Float64Array, o: number, star: boolean, seed: number) => {
    map.map(px, py, 0, false, out, true, star ? 'star' : 'gas', seed);
    const x = out.x[0] - c[0], y = out.x[1] - c[1], z = out.x[2] - c[2];
    for (let k = 0; k < 3; k++) to[o + k] = inv * (R[3 * k]! * x + R[3 * k + 1]! * y + R[3 * k + 2]! * z);
  };
  // The map on a polar grid, finer inwards. Rows of azimuth repeat, so that no cell sees an end.
  const radiusAt = (i: number) => radius * (i / nR) ** 1.35, W = nF + 1, P = new Float64Array(3 * (nR + 1) * W), relax = new Float32Array((nR + 1) * W);
  for (let i = 0; i <= nR; i++) for (let j = 0; j <= nF; j++) {
    const r = Math.max(radiusAt(i), 1e-4), f = 2 * Math.PI * j / nF, o = i * W + j;
    out.relax = 0;
    map.map(r * Math.cos(f), r * Math.sin(f), 0, false, out, false, 'gas', 0);
    relax[o] = out.relax ?? 0;
    const x = out.x[0] - c[0], y = out.x[1] - c[1], z = out.x[2] - c[2];
    for (let k = 0; k < 3; k++) P[3 * o + k] = inv * (R[3 * k]! * x + R[3 * k + 1]! * y + R[3 * k + 2]! * z);
  }
  const bricks = new Map<number, number>(), held: Float32Array[] = [], cells: number[] = [];
  let last = NaN, lastBrick: Float32Array | null = null, full = false;
  const brickAt = (bx: number, by: number, bz: number) => {
    const key = ((bx + 1024) * 2048 + by + 1024) * 2048 + bz + 1024;
    if (key === last) return lastBrick!;
    let i = bricks.get(key);
    if (i === undefined) {
      if (held.length >= most) { full = true; return null; }
      i = held.length; bricks.set(key, i); held.push(new Float32Array(N * N * N * CH)); cells.push(bx, by, bz);
    }
    last = key; return lastBrick = held[i]!;
  };
  const add = (x: number, y: number, z: number) => {
    const bx = Math.floor(x / N), by = Math.floor(y / N), bz = Math.floor(z / N), b = brickAt(bx, by, bz);
    offset = CH * (x - N * bx + N * (y - N * by + N * (z - N * bz)));
    return b;
  };
  let offset = 0, given = 0;
  const t2 = (d: number) => { const a = Math.abs(d); return a < .5 ? .75 - a * a : a < 1.5 ? .5 * (1.5 - a) ** 2 : 0; };
  /** Mass on the 27 texels round a place, all of it. */
  const drop = (x: number, y: number, z: number, m: number, ch: number) => {
    const u = x / h - .5, v = y / h - .5, w = z / h - .5, a = Math.round(u), b = Math.round(v), e = Math.round(w), k = m / (h * h * h);
    for (let r = -1; r <= 1; r++) for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const g = t2(a + p - u) * t2(b + q - v) * t2(e + r - w) * k;
      if (g > 0) { const to = add(a + p, b + q, e + r); if (to) to[offset + ch]! += g; }
    }
  };
  const wide = 1.4 * h, tall = REACH * h, wide2 = wide * wide, loose = new Float64Array(3), N0 = [0, 0, 0], C0 = [0, 0, 0], cell = [0, 0, 0], far = [0, 0, 0];
  for (let i = 0; i < nR && !full; i++) for (let j = 0; j < nF; j++) {
    const a = 3 * (i * W + j), b = a + 3, d = a + 3 * W, e = d + 3, r0 = radiusAt(i), r1 = radiusAt(i + 1);
    const len = (p: number, q: number) => Math.hypot(P[q]! - P[p]!, P[q + 1]! - P[p + 1]!, P[q + 2]! - P[p + 2]!);
    const nu = Math.min(MOST_ACROSS, Math.ceil(Math.max(len(a, d), len(b, e)) / (.95 * h))) || 1, nv = Math.min(MOST_ACROSS, Math.ceil(Math.max(len(a, b), len(d, e)) / (.95 * h))) || 1;
    for (let iu = 0; iu < nu; iu++) {
      const u = (iu + .5) / nu, r = r0 + u * (r1 - r0), dr = (r1 - r0) / nu, df = 2 * Math.PI / nF / nv, area0 = r * dr * df;
      const sg = src.gas(r), ss = src.stars(r);
      if (!(sg > 0 || ss > 0)) continue;
      for (let iv = 0; iv < nv; iv++) {
        const v = (iv + .5) / nv, f = 2 * Math.PI * (j + v) / nF, cf = Math.cos(f), sf = Math.sin(f);
        // Place, and how it moves with radius (U) and along the circle (V), per canonical length.
        const w00 = (1 - u) * (1 - v), w01 = (1 - u) * v, w10 = u * (1 - v), w11 = u * v;
        const p = [0, 1, 2].map(k => w00 * P[a + k]! + w01 * P[b + k]! + w10 * P[d + k]! + w11 * P[e + k]!) as [number, number, number];
        const kr = 1 / (r1 - r0), kf = nF / (2 * Math.PI * r);
        const U0 = kr * ((1 - v) * (P[d]! - P[a]!) + v * (P[e]! - P[b]!)), U1 = kr * ((1 - v) * (P[d + 1]! - P[a + 1]!) + v * (P[e + 1]! - P[b + 1]!)), U2 = kr * ((1 - v) * (P[d + 2]! - P[a + 2]!) + v * (P[e + 2]! - P[b + 2]!));
        const V0 = kf * ((1 - u) * (P[b]! - P[a]!) + u * (P[e]! - P[d]!)), V1 = kf * ((1 - u) * (P[b + 1]! - P[a + 1]!) + u * (P[e + 1]! - P[d + 1]!)), V2 = kf * ((1 - u) * (P[b + 2]! - P[a + 2]!) + u * (P[e + 2]! - P[d + 2]!));
        let n0 = U1 * V2 - U2 * V1, n1 = U2 * V0 - U0 * V2, n2 = U0 * V1 - U1 * V0;
        const cross = Math.hypot(n0, n1, n2), area = Math.max(cross, LEAST_AREA);
        if (cross > 1e-9) { n0 /= cross; n1 /= cross; n2 /= cross; } else { n0 = n1 = 0; n2 = 1; }
        const rel = w00 * relax[a / 3]! + w01 * relax[b / 3]! + w10 * relax[d / 3]! + w11 * relax[e / 3]!;
        given += sg * area0;
        drop(p[0], p[1], p[2], sg * area0, 7);
        if (rel > .02) {
          at(r * cf, r * sf, loose, 0, true, 1 + i * 7919 + j * 104729 + iu * 31 + iv);
          // `at` gives the place between flow and remnant; the loose share is all that has left the sheet.
          drop(loose[0]!, loose[1]!, loose[2]!, ss * area0 * rel, 6);
        }
        if (ss > 0) drop(p[0], p[1], p[2], ss * area0 * (1 - rel), 8);
        // The sheet's own metric, held away from a line.
        const uu = U0 * U0 + U1 * U1 + U2 * U2, vv = V0 * V0 + V1 * V1 + V2 * V2, uv = U0 * V0 + U1 * V1 + U2 * V2, ease = .02 * (uu + vv);
        const guu = uu + ease, gvv = vv + ease, det = guu * gvv - uv * uv, weight = (sg + 1e-6) / area * area0 * cross;
        // Texels within `tall` of the sheet and `wide` of the parcel along it: rows along the axis nearest the normal.
        N0[0] = n0; N0[1] = n1; N0[2] = n2;
        const m0 = Math.abs(n0), m1 = Math.abs(n1), m2 = Math.abs(n2), K = m2 >= m0 && m2 >= m1 ? 2 : m1 >= m0 ? 1 : 0, A = (K + 1) % 3, B = (K + 2) % 3;
        for (let k = 0; k < 3; k++) C0[k] = p[k]! / h - .5;
        const ra = wide * Math.sqrt(1 - N0[A]! ** 2) + tall * Math.abs(N0[A]!), rb = wide * Math.sqrt(1 - N0[B]! ** 2) + tall * Math.abs(N0[B]!), rk = wide * Math.sqrt(1 - N0[K]! ** 2) + tall * Math.abs(N0[K]!);
        for (let ia = Math.ceil(C0[A]! - ra / h); ia <= C0[A]! + ra / h; ia++) for (let ib = Math.ceil(C0[B]! - rb / h); ib <= C0[B]! + rb / h; ib++) {
          const fa = (ia - C0[A]!) * h, fb = (ib - C0[B]!) * h, side = N0[A]! * fa + N0[B]! * fb, flat = fa * fa + fb * fb;
          const e0 = (-tall - side) / N0[K]!, e1 = (tall - side) / N0[K]!, from = Math.max(-rk, Math.min(e0, e1)), upto = Math.min(rk, Math.max(e0, e1));
          for (let ik = Math.ceil(C0[K]! + from / h); ik <= C0[K]! + upto / h; ik++) {
            const fk = (ik - C0[K]!) * h, off = side + N0[K]! * fk, flat2 = flat + fk * fk - off * off;
            if (flat2 >= wide2) continue;
            cell[A] = ia; cell[B] = ib; cell[K] = ik; far[A] = fa; far[B] = fb; far[K] = fk;
            const to = add(cell[0]!, cell[1]!, cell[2]!);
            if (!to) continue;
            const du = U0 * far[0]! + U1 * far[1]! + U2 * far[2]!, dv = V0 * far[0]! + V1 * far[1]! + V2 * far[2]!;
            const su = (gvv * du - uv * dv) / det, sv = (guu * dv - uv * du) / det;
            // A sheet that passes near counts for more than one that only reaches here.
            const q = 1 - flat2 / wide2, t = off / h, g = weight * q * q * Math.exp(-1.4 * t * t);
            const X = r * cf + su * cf - sv * sf, Y = r * sf + su * sf + sv * cf;
            to[offset]! += g; to[offset + 1]! += g * X; to[offset + 2]! += g * Y; to[offset + 3]! += g * off;
            to[offset + 4]! += g * (X * X + Y * Y + off * off); to[offset + 5]! += g / area;
          }
        }
      }
    }
  }
  if (full || !held.length) return null;
  return pack(level, h, held, bricks, cells, given);
}

function pack(level: number, h: number, held: Float32Array[], bricks: Map<number, number>, cells: number[], given: number): CarriedField {
  const N = CARRY_CELLS, S = CARRY_STORED, n = held.length, block = S * S * S * 4;
  // What the reader takes, once a texel: a sheet where the origins agree, else what lies there.
  const made = held.map(t => {
    const out = new Float32Array(N * N * N * 8);
    for (let i = 0; i < N * N * N; i++) {
      const o = CH * i, g = t[o]!, to = 8 * i;
      let one = 0;
      if (g > 0) {
        const x = t[o + 1]! / g, y = t[o + 2]! / g, z = t[o + 3]! / g;
        // The spread that is not the height above one sheet, in texels where the gas is now. Near a sheet it is its bend alone.
        const spread = Math.sqrt(Math.max(0, t[o + 4]! / g - x * x - y * y - z * z)) / h;
        one = falls(1.2, 3.5, spread);
        const w = Math.max(one, 1e-3) , thin = t[o + 5]! / g;
        out[to] = x * w; out[to + 1] = y * w; out[to + 2] = z * w; out[to + 3] = w;
        out[to + 4] = thin * w;
      }
      const stars = t[o + 8]!, gone = t[o + 6]!;
      out[to + 5] = (1 - one) * t[o + 7]!;
      out[to + 6] = (1 - one) * stars + gone;
      out[to + 7] = one * (stars + gone > 0 ? stars / (stars + gone) : 1);
    }
    return out;
  });
  let laid = 0, single = 0;
  held.forEach((t, b) => { for (let i = 0; i < N * N * N; i++) { const m = t[CH * i + 7]!; laid += m; single += m - made[b]![8 * i + 5]!; } });
  const texels = new Uint16Array(n * 2 * block), one = f32ToF16Bits;
  const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let b = 0; b < n; b++) {
    const c = [cells[3 * b]!, cells[3 * b + 1]!, cells[3 * b + 2]!];
    c.forEach((x, k) => { lo[k] = Math.min(lo[k]!, x * N * h); hi[k] = Math.max(hi[k]!, (x + 1) * N * h); });
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x - 1, v = y - 1, w = z - 1, bx = u < 0 ? -1 : u >= N ? 1 : 0, by = v < 0 ? -1 : v >= N ? 1 : 0, bz = w < 0 ? -1 : w >= N ? 1 : 0;
      const from = bx || by || bz ? bricks.get(((c[0]! + bx + 1024) * 2048 + c[1]! + by + 1024) * 2048 + c[2]! + bz + 1024) : b;
      if (from === undefined) continue;
      const o = 8 * (u - N * bx + N * (v - N * by + N * (w - N * bz))), m = made[from]!, to = 4 * (x + S * (y + S * z));
      for (let k = 0; k < 4; k++) { texels[2 * block * b + to + k] = one(m[o + k]!); texels[2 * block * b + block + to + k] = one(m[o + 4 + k]!); }
    }
  }
  return { level, edge: N * h, left: 1, starsStay: false, cells: Int32Array.from(cells), texels, lo, hi, kept: laid * h ** 3 / Math.max(given, 1e-30), single: single / Math.max(laid, 1e-30) };
}

/** The carried gas of a placed galaxy, if its map tears it: its own gas and stars, forward through that map. */
export function carriedGas(ctx: GalaxyStructureContext, map: DeformationMap | null, place: VtPlace, most?: number): CarriedField | undefined {
  if (!map || map.kind !== 'tidal' || !ctx.gas) return undefined;
  const t = ctx.gas.tables, g = t.profiles, k = t.kpcPerUnit;
  const column = (r: number) => atomicColumn(g, r) + molecularColumn(g, r) / g.masses.mH2 * t.mH2;
  // To where the column falls under a tenth of a solar mass a square parsec: thinner gas is ionised by the light between galaxies.
  let radius = t.maxR;
  while (radius > 8 && column(radius) < .1) radius *= .98;
  const field = carry({ map, place, radius: radius / k,
    gas: r => KAPPA_D * radialPair(t, r * k).dg * column(r * k),
    stars: r => Math.exp(-r / SCENE_RD) / (2 * Math.PI * SCENE_RD ** 2) }, most);
  return field ? { ...field, left: map.dustRemaining ?? 1, starsStay: !!map.starsStay } : undefined;
}
