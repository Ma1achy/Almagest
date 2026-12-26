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
import { meanDustColumn } from '../physics/dust/dust-columns';
import { atomicColumn, molecularColumn } from '../physics/gas/profiles';
import { SCENE_RD } from '../physics/units';
import { evalDiscWarpZ, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { packCarried, CARRY_CHANNELS as CH } from './pack-carried';
import { metaArchetype, metaComponent, SplatArchetype, SplatComponent, VolumeKind, Word } from '../types';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../generated/abi';
import { randF32 } from '../../core/rng';
import { STREAM_PHOTO_VARIATION } from '../../core/streams';
import { vtCellSize } from './lattice';
import { vtLocal, type VtPlace } from './placement';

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
  plane?(x: number, y: number): number;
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
  /** The young were set by the gas as it is now (moveBirths): the reader need not weigh them again. */
  born: boolean;
  /** Share of the gas the encounter has left (stars were made of the rest). */
  left: number;
  /** Of all gas: laid down over given, and the share that is in one sheet. */
  kept: number; single: number; starsKept: number;
  /** All the gas given, in the units of `texels`: dust column times area. */
  given: number;
}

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
  const nR = 96, nF = 192;
  const out: MapSample = { x: [0, 0, 0], J: new Float64Array(9), stretch: 1, unbound: false };
  // The map on a polar grid, finer inwards. Rows of azimuth repeat, so that no cell sees an end.
  const radiusAt = (i: number) => radius * (i / nR) ** 1.35, W = nF + 1, P = new Float64Array(3 * (nR + 1) * W), Z0 = new Float64Array((nR + 1) * W), relax = new Float32Array((nR + 1) * W);
  for (let i = 0; i <= nR; i++) for (let j = 0; j <= nF; j++) {
    const r = Math.max(radiusAt(i), 1e-4), f = 2 * Math.PI * j / nF, o = i * W + j;
    const px = r * Math.cos(f), py = r * Math.sin(f), pz = src.plane?.(px, py) ?? 0;
    Z0[o] = pz;
    out.relax = 0;
    map.map(px, py, pz, false, out, false, 'gas', 0);
    relax[o] = out.relax ?? 0;
    P.set(vtLocal(place, ...out.x), 3 * o);
  }
  const bricks = new Map<number, number>(), held: Float64Array[] = [], cells: number[] = [];
  let last = NaN, lastBrick: Float64Array | null = null, full = false;
  const brickAt = (bx: number, by: number, bz: number) => {
    const key = ((bx + 1024) * 2048 + by + 1024) * 2048 + bz + 1024;
    if (key === last) return lastBrick!;
    let i = bricks.get(key);
    if (i === undefined) {
      if (held.length >= most) { full = true; return null; }
      i = held.length; bricks.set(key, i); held.push(new Float64Array(N * N * N * CH)); cells.push(bx, by, bz);
    }
    last = key; return lastBrick = held[i]!;
  };
  const add = (x: number, y: number, z: number) => {
    const bx = Math.floor(x / N), by = Math.floor(y / N), bz = Math.floor(z / N), b = brickAt(bx, by, bz);
    offset = CH * (x - N * bx + N * (y - N * by + N * (z - N * bz)));
    return b;
  };
  let offset = 0, given = 0, starsGiven = 0;
  const t2 = (d: number) => { const a = Math.abs(d); return a < .5 ? .75 - a * a : a < 1.5 ? .5 * (1.5 - a) ** 2 : 0; };
  /** Mass on the 27 texels round a place, all of it. */
  const drop = (x: number, y: number, z: number, m: number, ch: number) => {
    const u = x / h - .5, v = y / h - .5, w = z / h - .5, a = Math.round(u), b = Math.round(v), e = Math.round(w), k = m / (h * h * h);
    for (let r = -1; r <= 1; r++) for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const g = t2(a + p - u) * t2(b + q - v) * t2(e + r - w) * k;
      if (g > 0) { const to = add(a + p, b + q, e + r); if (to) to[offset + ch]! += g; }
    }
  };
  const wide = 1.4 * h, tall = REACH * h, wide2 = wide * wide, N0 = [0, 0, 0], C0 = [0, 0, 0], cell = [0, 0, 0], far = [0, 0, 0];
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
        const z0 = w00 * Z0[a / 3]! + w01 * Z0[b / 3]! + w10 * Z0[d / 3]! + w11 * Z0[e / 3]!;
        given += sg * area0;
        starsGiven += ss * area0;
        drop(p[0], p[1], p[2], sg * area0, 7);
        if (rel > 0) {
          const seed = 1 + i * 7919 + j * 104729 + iu * 31 + iv;
          map.map(r * cf, r * sf, z0, false, out, true, 'star', seed);
          drop(...vtLocal(place, ...out.x), ss * area0 * rel, 6);
        }
        if (ss > 0) drop(p[0], p[1], p[2], ss * area0 * (1 - rel), 8);
        // The sheet's own metric, held away from a line.
        const uu = U0 * U0 + U1 * U1 + U2 * U2, vv = V0 * V0 + V1 * V1 + V2 * V2, uv = U0 * V0 + U1 * V1 + U2 * V2, ease = .02 * (uu + vv);
        const guu = uu + ease, gvv = vv + ease, det = guu * gvv - uv * uv;
        // source: surface change of variables, dA = |dr × r⁻¹dφ| r dr dφ.
        const weight = area0 * cross;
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
            const X = r * cf + su * cf - sv * sf, Y = r * sf + su * sf + sv * cf, Z = (src.plane ? src.plane(X, Y) : 0) + off;
            to[offset]! += g; to[offset + 1]! += g * X; to[offset + 2]! += g * Y; to[offset + 3]! += g * Z;
            to[offset + 4]! += g * (X * X + Y * Y + Z * Z); to[offset + 5]! += g / area;
            to[offset + 9]! += g * (1 - rel);
            to[offset + 10]! += g * n0; to[offset + 11]! += g * n1; to[offset + 12]! += g * n2;
          }
        }
      }
    }
  }
  if (full || !held.length) return null;
  return packCarried(level, h, held, bricks, cells, given, starsGiven, src, N);
}

/**
 * Stars born a unit of area at a gas column (solar masses a square parsec; any unit out): as its molecular part, at one rate, and
 * atomic gas turns molecular past 9 to 14 (Bigiel+2008). So the outer gas of a disc bears next to none until it is pressed together.
 */
const born = (column: number, half = 12) => column / (1 + (half / column) ** 3);

/** Share of the groups that stand where the gas is, and not where the disc at rest bears stars. */
const SPREAD = .35;
/**
 * Where the young of a carried disc were born: stars form in the gas as it is now, so gas that was pressed together bears more and
 * gas that was drawn out less, also where the disc at rest bears none. A group's place must not hang on the moment, or it would jump
 * as the clock runs: a fixed share of the groups is spread over the gas at rest, and each shines by what is born round it now over
 * how many groups stand there. Gives for the group at x, y its place on the disc at rest and its light over what it had; `id` draws it.
 */
export function birthplaces(map: DeformationMap, where: VtPlace, column: (r: number) => number, radius: number, seed: number): (x: number, y: number, id: number) => readonly [number, number, number] {
  const nR = 96, nF = 192, turn = 2 * Math.PI, s: MapSample = { x: [0, 0, 0], J: new Float64Array(9), stretch: 1, unbound: false };
  const rest = new Float64Array(nR * nF), now = new Float64Array(nR * nF), sum = new Float64Array(nR * nF), at = [new Float32Array(3 * nR * nF), new Float32Array(3 * nR * nF)] as const;
  // How dense the gas is, at rest and moved: its mass on a lattice of .25 units. The stretch of the map would say so for one sheet,
  // and says nothing where the strands of a torn disc run through each other.
  const lattice = [new Map<number, number>(), new Map<number, number>()] as const, size = .25;
  const round = (p: Float32Array, o: number, each: (cell: number, w: number) => void) => {
    const x = p[o]! / size + 512, y = p[o + 1]! / size + 512, z = p[o + 2]! / size + 512, a = Math.floor(x), b = Math.floor(y), e = Math.floor(z);
    for (let k = 0; k < 8; k++) each(((a + (k & 1)) * 1024 + b + (k >> 1 & 1)) * 1024 + e + (k >> 2), Math.abs(1 - (k & 1) - x + a) * Math.abs(1 - (k >> 1 & 1) - y + b) * Math.abs(1 - (k >> 2) - z + e));
  };
  for (let i = 0; i < nR; i++) for (let j = 0; j < nF; j++) {
    const o = 3 * (i * nF + j), r = radius * (i + .5) / nR, f = turn * (j + .5) / nF, m = r * column(r);
    at[0].set([r * Math.cos(f), r * Math.sin(f), 0], o);
    map.map(at[0][o]!, at[0][o + 1]!, 0, false, s, true, 'gas', 0);
    at[1].set(vtLocal(where, ...s.x), o);
    for (const q of [0, 1] as const) round(at[q], o, (cell, w) => lattice[q].set(cell, (lattice[q].get(cell) ?? 0) + m * w));
  }
  let was = 0, is = 0;
  for (let i = 0; i < nR; i++) for (let j = 0; j < nF; j++) {
    const r = radius * (i + .5) / nR, there = column(r), dense = [0, 0];
    for (const q of [0, 1] as const) round(at[q], 3 * (i * nF + j), (cell, w) => { dense[q]! += w * (lattice[q].get(cell) ?? 0); });
    const press = Math.min(12, dense[1]! / Math.max(dense[0]!, 1e-30));
    was += rest[i * nF + j] = r * born(there);
    // Stars a unit of gas: the disc at rest holds `press` times less of it a unit of area.
    is += now[i * nF + j] = r * born(there * press, map.molecularAt) / Math.max(press, 1e-6);
  }
  if (!(was > 0 && is > 0)) return (x, y) => [x, y, 1];
  // Groups a cell: as the disc at rest bears them, and as its gas lies. Then the light of each.
  let mass = 0;
  for (let k = 0; k < sum.length; k++) sum[k] = mass += radius * (Math.floor(k / nF) + .5) / nR * column(radius * (Math.floor(k / nF) + .5) / nR);
  const light = now.map((n, k) => n / is / ((1 - SPREAD) * rest[k]! / was + SPREAD * (sum[k]! - (k ? sum[k - 1]! : 0)) / mass));
  return (x, y, id) => {
    const u = (l: number) => randF32(seed, STREAM_PHOTO_VARIATION, 15400 + l, id);
    if (u(0) >= SPREAD) {
      const i = Math.floor(Math.hypot(x, y) / radius * nR), j = Math.min(nF - 1, Math.floor((Math.atan2(y, x) / turn + 1) % 1 * nF));
      return [x, y, i < nR ? light[i * nF + j]! : 1];
    }
    const want = u(1) * mass;
    let lo = 0, hi = sum.length - 1;
    while (lo < hi) { const m = lo + hi >> 1; if (sum[m]! < want) lo = m + 1; else hi = m; }
    const r = radius * (Math.floor(lo / nF) + u(2)) / nR, f = turn * (lo % nF + u(3)) / nF;
    return [r * Math.cos(f), r * Math.sin(f), light[lo]!];
  };
}
/** The same for a galaxy's rows of points, before they are moved, and for its groups as the star map takes them. */
export function moveBirths(ctx: GalaxyStructureContext, map: DeformationMap, where: VtPlace, splats: Float32Array, count: number): void {
  if (!map.smooth) return;
  const { column, radius, k } = discGas(ctx), place = birthplaces(map, where, r => column(r * k), radius / k, ctx.params.seed >>> 0);
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length), sums = new Map<number, [number, number]>(), rows: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS, meta = words[o + Word.meta]!, kind = metaArchetype(meta);
    if (metaComponent(meta) !== SplatComponent.CLUMP || kind === VolumeKind.STELLAR || kind === SplatArchetype.FRACTAL_DUST) continue;
    // Drawn by its place: a group and the gas it lights stand at one and go together.
    const [x, y, w] = place(splats[o]!, splats[o + 1]!, (Math.imul(words[o]!, 0x9e3779b1) ^ words[o + 1]!) >>> 0), a = splats[o + Word.log_amp]!, l = a > 20 ? a : Math.log1p(Math.exp(a)), sum = sums.get(kind) ?? [0, 0];
    splats[o] = x; splats[o + 1] = y;
    sum[0] += l; sum[1] += l * w; sums.set(kind, sum); rows.push([o, kind, l * w]);
  }
  // The light of each kind stays, whatever the draw.
  for (const [o, kind, now] of rows) { const [was, all] = sums.get(kind)!, l = all > 0 ? now * was / all : 0; splats[o + Word.log_amp] = l > 20 ? l : Math.log(Math.expm1(Math.max(l, 1e-9))); }
  const young = ctx.young, was = [0, 0], all = [0, 0];
  if (!young) return;
  for (let i = 0; i < young.length; i += 5) {
    const [x, y, w] = place(young[i]!, young[i + 1]!, 1e8 + i / 5);
    young[i] = x; young[i + 1] = y;
    for (const c of [0, 1]) { was[c]! += young[i + 3 + c]!; all[c]! += young[i + 3 + c]! *= w; }
  }
  for (let i = 0; i < young.length; i += 5) for (const c of [0, 1]) if (all[c]! > 0) young[i + 3 + c]! *= was[c]! / all[c]!;
}

/** The disc's gas: column in solar masses a square parsec at a radius in kpc, and how far it is followed. */
function discGas(ctx: GalaxyStructureContext) {
  const t = ctx.gas!.tables, g = t.profiles, column = (r: number) => atomicColumn(g, r) + molecularColumn(g, r) / g.masses.mH2 * t.mH2;
  // To where the column falls under a tenth of a solar mass a square parsec: thinner gas is ionised by the light between galaxies.
  let radius = t.maxR;
  while (radius > 8 && column(radius) < .1) radius *= .98;
  return { t, column, radius, k: t.kpcPerUnit };
}

/** The carried gas of a placed galaxy, if its map tears it: its own gas and stars, forward through that map. */
export function carriedGas(ctx: GalaxyStructureContext, map: DeformationMap | null, place: VtPlace, most?: number): CarriedField | undefined {
  if (!map || map.kind !== 'tidal' || !ctx.gas) return undefined;
  const { t, radius, k } = discGas(ctx);
  const warped = ctx.params.warpStrength;
  const field = carry({ map, place, radius: radius / k,
    plane: warped ? (x, y) => evalDiscWarpZ(ctx, Math.hypot(x, y), Math.atan2(y, x)) : undefined,
    gas: r => meanDustColumn(t, r * k),
    stars: r => Math.exp(-r / SCENE_RD) / (2 * Math.PI * SCENE_RD ** 2) }, most);
  if (!field) throw new Error('No bricks for the deformed galaxy');
  return { ...field, left: map.dustRemaining ?? 1, starsStay: !!map.starsStay, born: !!map.smooth };
}
