// Every halo that stands alone today, tile by tile: large ones are peaks (peaks.ts),
// smaller ones follow a law. Each also stands for its own past: what it was at any
// earlier time, and all that ever fell into it (members.ts).
//
// The law for small haloes. In a cell of 1 Mpc that no peak owns, haloes of mass M are
// drawn at a rate  n(M) e^(a d) / W(a),  d the density in a ball of 2.6e12 Suns there.
// n is Sheth & Tormen (1999); a(M) is chosen so that their clustering is that of Tinker
// et al. (2010). W and the clustering of each a are averages over the share of space left
// by the peaks, measured on 64 tiles of level 9 (1.7e7 Mpc^3): tools/objects/universe/cal.ts.
// It costs a thousandth of finding them as peaks.
import { child, normal, uniform, type Name } from '../census/chance';
import { LAW, haloPath, type Path } from '../census/galaxy';
import { TILE, type Vec3 } from '../interface';
import { growth2, haloBias, haloCount, massIn, radiusOf } from '../time/cosmology';
import { exp, log, pow } from '../det';
import { RADII, sample, spacing } from '../address/field';
import { hashCell } from '../noise';
import { SURE } from '../web/peaks';
import { FINEST, type Knot } from '../web/tree';

export const D2_NOW = growth2(0);
/** Levels of the law, and their least mass: 10, 11, 12. The top is where peaks take over. */
export const LAW_LEVELS = [10, 11, 12] as const, LEAST = [3e11, 3.3e10, 4e9] as const;
export const DEEPEST = 12;

/** Share of all haloes that are peaks of level 9, by log10 mass: measured on the same tiles. */
const FOUND_FROM = 12.3, FOUND = [0, 0.1, 0.23, 0.38, 0.53, 0.67, 0.78, 0.87, 0.95, 1];
export function foundAsPeaks(logM: number) {
  const x = (logM - FOUND_FROM) / 0.1;
  if (x <= 0) return 0;
  if (x >= FOUND.length - 1) return 1;
  const i = Math.floor(x);
  return FOUND[i]! + (FOUND[i + 1]! - FOUND[i]!) * (x - i);
}
// a, mean weight over all space, and the clustering (Lagrangian bias) it gives.
const TILTS = [
  [-0.5, 1.3959, -0.491], [-0.4, 1.1629, -0.429], [-0.3, 0.9954, -0.369], [-0.2, 0.8743, -0.313], [-0.1, 0.7872, -0.259],
  [0, 0.7257, -0.208], [0.1, 0.6842, -0.159], [0.2, 0.659, -0.113], [0.3, 0.6477, -0.069], [0.4, 0.6489, -0.028], [0.5, 0.6621, 0.012], [0.6, 0.6874, 0.051],
] as const;
function tiltFor(bias: number) {
  let i = 0;
  while (i < TILTS.length - 2 && TILTS[i + 1]![2] < bias) i++;
  const [a0, w0, b0] = TILTS[i]!, [a1, w1, b1] = TILTS[i + 1]!, f = Math.max(0, Math.min(1, (bias - b0) / (b1 - b0)));
  return { a: a0 + (a1 - a0) * f, w: w0 + (w1 - w0) * f };
}

const D_LO = -4, D_STEP = 0.05, D_N = 241, PARTS = 12;
interface LawTable { rate: Float64Array; share: Float64Array; logM: Float64Array; step: number }
let laws: LawTable[] | undefined;
/** For each law level: haloes per cell against density, and how they split by mass. */
function lawTables(): LawTable[] {
  return laws ??= LAW_LEVELS.map((_, q) => {
    const lo = Math.log10(LEAST[q]!), hi = q ? Math.log10(LEAST[q - 1]!) : FOUND_FROM + 0.1 * (FOUND.length - 1), step = (hi - lo) / PARTS;
    const logM = Float64Array.from({ length: PARTS }, (_, i) => lo + i * step), rate = new Float64Array(D_N), share = new Float64Array(D_N * PARTS);
    logM.forEach((l, i) => {
      const M = pow(10, l + step / 2), n = haloCount(M, 1) * step * Math.LN10 * (1 - foundAsPeaks(l + step / 2)), t = tiltFor(haloBias(M, 1) - 1);
      for (let d = 0; d < D_N; d++) { const v = n / t.w * exp(t.a * (D_LO + d * D_STEP)); rate[d]! += v; share[d * PARTS + i] = rate[d]!; }
    });
    return { rate, share, logM, step };
  });
}

/** Haloes of one tile. `at` is today's place, Mpc from the tile's low corner. */
export interface HostTile {
  expected?: number;
  level: number; cell: Vec3; corner: Vec3; count: number;
  name: Uint32Array; at: Float64Array; pull: Float32Array; pull2: Float32Array;
  /** log10 mass today, and speed of growth over the mean. */ logM: Float32Array; speed: Float32Array;
  born: Float32Array; slot: Uint8Array; lattice: Int32Array;
  /** Where they lie, at any time, Mpc: low corner, high corner. */ box: Float64Array;
  /** Largest mass today. */ top: number;
  /** For each of the eight tiles below, eight boxes where its haloes can lie. */ below?: Float64Array;
}
export const hostBytes = (t: HostTile) => 3500 + t.count * (8 + 24 + 12 + 12 + 4 + 4 + 4 + 1 + 12);

interface Row { name: Name; x: Vec3; p: Vec3; p2: Vec3; logM: number; speed: number; born: number; slot: number; cell: Vec3 }
function gather(level: number, cell: Vec3, rows: Row[]): HostTile {
  const n = rows.length, h = spacing(level) * TILE, box = Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
  const t: HostTile = {
    level, cell, corner: cell.map(c => c * h) as Vec3, count: n, name: new Uint32Array(2 * n), at: new Float64Array(3 * n), pull: new Float32Array(3 * n), pull2: new Float32Array(3 * n),
    logM: new Float32Array(n), speed: new Float32Array(n), born: new Float32Array(n), slot: new Uint8Array(n), lattice: new Int32Array(3 * n), box, top: 0,
  };
  // heaviest first, so that a search for bright ones can stop early
  rows.sort((a, b) => b.logM - a.logM || a.name.hi - b.name.hi || a.name.lo - b.name.lo);
  rows.forEach((r, i) => {
    t.name[2 * i] = r.name.hi; t.name[2 * i + 1] = r.name.lo; t.logM[i] = r.logM; t.speed[i] = r.speed; t.born[i] = r.born; t.slot[i] = r.slot;
    t.pull.set(r.p, 3 * i); t.pull2.set(r.p2, 3 * i); t.lattice.set(r.cell, 3 * i);
    for (let a = 0; a < 3; a++) {
      const now = r.x[a]! + t.pull[3 * i + a]! + t.pull2[3 * i + a]! * D2_NOW;
      t.at[3 * i + a] = now;
      box[a] = Math.min(box[a]!, r.x[a]!, now); box[a + 3] = Math.max(box[a + 3]!, r.x[a]!, now);
    }
  });
  if (n) for (let a = 0; a < 3; a++) { box[a]! += t.corner[a]!; box[a + 3]! += t.corner[a]!; }
  t.top = n ? pow(10, t.logM[0]!) : 0;
  return t;
}

/** Mean and spread of ln(growth steps per doubling of mass) by step of the ladder, measured: how fast the web says a halo grows. */
const PACE = [-0.797, -0.595, -0.545], PACE_SPREAD = 0.342;
export const pathFor = (logM: number, speed: number, causes?: Path['causes']): Path => haloPath(pow(10, logM), 0, speed, causes);

export function sampleHost(n: Name, logM: number, causes?: Path['causes']) {
  const massSolar = 10 ** logM, spread = LAW.growthSpread;
  const speed = Math.exp(spread * Math.max(-2.6, Math.min(2.6, normal(n, 76))) - spread ** 2 / 2);
  const keep = Math.min(1, 30 / (0.15 * (massSolar / LEAST[2]!) ** 0.95));
  return { path: haloPath(massSolar, 0, speed, causes), keep };
}

/** Radius today of the ball of early matter that a peak has gathered, Mpc. */
function gathered(p: Knot['peaks'], i: number) {
  const D = p.born[i]!, next = p.next[i]!, on = Math.min(1, -log(D) / log(next / D));
  return radiusOf(massIn(p.radius[i]!) * pow(2, on) * pow(Math.max(1 / next, 1), 0.7));
}
const FALL_REACH = 2;
/** Matter just outside a large halo is falling onto it, faster than smoothed linear motion says. For a halo of radius `own` at x
 *  (Mpc from the tile's corner): its pull, bent towards the largest halo within two of that one's radii.
 *  The shell at u radii ends at r200 (1 + 7.5 (u - 1)) today: u = 1 has just fallen in, u = 1.4 is turning round at 4 r200.
 *  Spherical collapse, density (1 - d / 1.686)^-1.686 for a linear mean density d = 1.686 u^-1.2 inside, gives
 *  4.4 and 8.5 r200 at u = 1.4 and 2 (DERIVED). Beyond, plain motion does as well: carried on to 2.6 it lowered the clustering at 2 Mpc. */
function drawnIn(g: Float64Array, x: Vec3, pull: Vec3, own: number): Vec3 {
  // largest first, so the first that is near enough is the one
  for (let j = 0; j < g.length; j += 8) {
    const R = g[j + 3]!, end = g[j + 7]!;
    if (R <= own * 1.15) break;
    const dx = x[0] - g[j]!, dy = x[1] - g[j + 1]!, dz = x[2] - g[j + 2]!, u = Math.sqrt(dx * dx + dy * dy + dz * dz) / R;
    if (u >= end || u < 0.3) continue;
    const f = Math.min(1, (end - u) / 0.8), w = f * f * (3 - 2 * f), to = (1 + 7.5 * Math.max(0, u - 1)) / (5.848 * u) - 1;
    return [pull[0] + w * (g[j + 4]! + dx * to - pull[0]), pull[1] + w * (g[j + 5]! + dy * to - pull[1]), pull[2] + w * (g[j + 6]! + dz * to - pull[2])];
  }
  return pull;
}
const known = new WeakMap<Knot, Float64Array>();
/** Those of them that can bend anything in a box: low corner and width, Mpc from the tile's corner. */
function giantsBy(k: Knot, lo: Vec3, wide: number) {
  const g = giants(k), out: number[] = [];
  for (let j = 0; j < g.length; j += 8) {
    let d2 = 0;
    for (let a = 0; a < 3; a++) { const d = Math.max(0, lo[a]! - g[j + a]!, g[j + a]! - lo[a]! - wide); d2 += d * d; }
    if (d2 < (g[j + 7]! * g[j + 3]!) ** 2) for (let a = 0; a < 8; a++) out.push(g[j + a]!);
  }
  return Float64Array.from(out);
}
/** All haloes a tile knows of, largest first: place from its corner, gathered radius, pull, how many radii it reaches. */
function giants(k: Knot) {
  const old = known.get(k);
  if (old) return old;
  const rows: number[][] = [];
  for (const { p } of k.chain) for (let j = 0; j < p.count; j++) if (p.real[j] && p.born[j]! <= 1) {
    // no further than every tile is sure to know it
    const R = gathered(p, j);
    rows.push([p.x[j]! + p.corner[0] - k.peaks.corner[0], p.y[j]! + p.corner[1] - k.peaks.corner[1], p.z[j]! + p.corner[2] - k.peaks.corner[2], R, p.pull[3 * j]!, p.pull[3 * j + 1]!, p.pull[3 * j + 2]!, Math.min(FALL_REACH, (SURE - 0.5) * spacing(p.level) / R)]);
  }
  rows.sort((a, b) => b[3]! - a[3]! || a[0]! - b[0]!);
  const made = Float64Array.from(rows.flat());
  known.set(k, made);
  return made;
}

/** The haloes of a level from 6 to 9: its patches that nothing has swallowed by today. */
export function peakHosts(k: Knot, seed: number): HostTile {
  const { peaks: p, level, cell } = k, rows: Row[] = [], h = spacing(level);
  k.patches.forEach(({ i, end }, q) => {
    const D = p.born[i]!, next = p.next[i]!, rung = p.rung[i]! as 0 | 1 | 2;
    if (D > 1 || end <= 1) return;
    const c = [0, 1, 2].map(a => p.cell[3 * i + a]! + cell[a]! * TILE) as Vec3;
    // its step on the whole ladder, and its cell
    const name = hashCell(seed, 3 * level - rung, ...c);
    const steps = log(next / D) / Math.LN2, on = Math.max(0, Math.min(1, -log(D) / log(next / D)));
    // masses come in steps of two: each is spread within its step, for its whole life
    const logM = Math.log10(massIn(RADII[rung] * h)) + Math.log10(2) * (on + uniform(name, 70) - 0.5) + 0.7 * Math.max(0, -Math.log10(next));
    const fast = Math.max(-2.6, Math.min(2.6, (PACE[rung]! - log(steps)) / PACE_SPREAD));
    const x: Vec3 = [p.x[i]!, p.y[i]!, p.z[i]!];
    rows.push({ name, x, p: drawnIn(giants(k), x, [k.pull[3 * q]!, k.pull[3 * q + 1]!, k.pull[3 * q + 2]!], gathered(p, i)), p2: [k.pull2[3 * q]!, k.pull2[3 * q + 1]!, k.pull2[3 * q + 2]!], logM, speed: exp(LAW.growthSpread * fast - LAW.growthSpread ** 2 / 2), born: D, slot: rung, cell: c });
  });
  const t = gather(level, cell, rows);
  t.below = reachOf(k, cell.map(c => c * TILE) as Vec3, TILE, h, level === FINEST);
  return t;
}
/** Boxes kept for each of the eight tiles below: each split in eight again, so that they hug the moved matter. */
export const SUBS = 8;
/** What finer waves, the second-order pull and falling onto large haloes can add to the pull read here, Mpc. The furthest
 *  stray among 3e5 haloes of 700 tiles sets it (tools/objects/universe/stray.ts). */
export const STRAY = { peaks: 6, law: 4.5 };
/** Where haloes of the eight tiles below can lie at any time: their own cells, moved by the least and most pull there.
 *  `from`: low corner of this tile in cells of the knot's field; `wide`: its width in those cells; h: Mpc a cell. */
const none = new Float64Array(0);
function reachOf(k: Knot, from: Vec3, wide: number, h: number, law: boolean) {
  const f = k.total, out = new Float64Array(8 * SUBS * 6), part = wide / 4, step = law ? Math.max(1, part / 4) : Math.floor(part / 4), stray = law ? STRAY.law : STRAY.peaks, corner = k.peaks.corner;
  const box = (lo: number[], w: number) => law ? giantsBy(k, lo.map((v, a) => v * h - corner[a]!) as Vec3, w * h) : none;
  for (let o = 0; o < 8; o++) for (let s = 0; s < SUBS; s++) {
    const lo = [((o >> 2) & 1) * 2 + ((s >> 2) & 1), ((o >> 1) & 1) * 2 + ((s >> 1) & 1), (o & 1) * 2 + (s & 1)].map((v, a) => from[a]! + v * part), least = [0, 0, 0], most = [0, 0, 0], g = box(lo, part);
    for (let x = lo[0]!; x <= lo[0]! + part; x += step) for (let y = lo[1]!; y <= lo[1]! + part; y += step) for (let z = lo[2]!; z <= lo[2]! + part; z += step) {
      const i = ((Math.round(x) - f.lo[0]) * f.n + Math.round(y) - f.lo[1]) * f.n + Math.round(z) - f.lo[2];
      let p: Vec3 = law ? calmPull(k, x, y, z) : [f.data[1]![i]! * f.scale[1]!, f.data[2]![i]! * f.scale[2]!, f.data[3]![i]! * f.scale[3]!];
      if (g.length) p = drawnIn(g, [x * h - corner[0], y * h - corner[1], z * h - corner[2]], p, 0);
      for (let a = 0; a < 3; a++) { least[a] = Math.min(least[a]!, p[a]!); most[a] = Math.max(most[a]!, p[a]!); }
    }
    for (let a = 0; a < 3; a++) { const q = (o * SUBS + s) * 6 + a; out[q] = lo[a]! * h + least[a]! - stray; out[q + 3] = (lo[a]! + part) * h + most[a]! + stray; }
  }
  return out;
}

/** Pull on a small halo at a place in cells of level 9. Waves of that level have long collapsed today; in straight-line motion
 *  they would carry haloes through the threads and out again, so they are left out (truncated Zel'dovich: Coles et al. 1993, from memory). */
const calmPull = (k: Knot, x: number, y: number, z: number): Vec3 => [sample(k.calm, 1, x / 2, y / 2, z / 2), sample(k.calm, 2, x / 2, y / 2, z / 2), sample(k.calm, 3, x / 2, y / 2, z / 2)];

const masks = new WeakMap<Knot, Uint8Array>();
/** Cells of a level-9 tile that belong to a larger halo. */
function owned(k: Knot) {
  const old = masks.get(k);
  if (old) return old;
  const m = new Uint8Array(TILE ** 3), h = spacing(FINEST), own = k.peaks.corner;
  for (const { p } of k.chain) for (let i = 0; i < p.count; i++) {
    if (!p.real[i] || p.born[i]! > 1) continue;
    const R = gathered(p, i) / h;
    const x = [p.x[i]!, p.y[i]!, p.z[i]!].map((v, a) => (v + p.corner[a]! - own[a]!) / h), lo = x.map(v => Math.max(0, Math.ceil(v - R))), hi = x.map(v => Math.min(TILE - 1, Math.floor(v + R)));
    for (let a = lo[0]!; a <= hi[0]!; a++) for (let b = lo[1]!; b <= hi[1]!; b++) for (let c = lo[2]!; c <= hi[2]!; c++) if ((a - x[0]!) ** 2 + (b - x[1]!) ** 2 + (c - x[2]!) ** 2 < R * R) m[(a * TILE + b) * TILE + c] = 1;
  }
  masks.set(k, m);
  return m;
}
/** The haloes of a level from 10 to 12: the part of its level-9 tile `k` that this tile covers. */
export function lawHosts(k: Knot, level: number, cell: Vec3, seed: number): HostTile {
  let expected = 0;
  const q = level - LAW_LEVELS[0], law = lawTables()[q]!, mask = owned(k), g = k.ground!, down = 2 ** (level - FINEST), wide = TILE / down, rows: Row[] = [];
  const from = cell.map(c => c * wide) as Vec3, base = k.cell.map(c => c * TILE) as Vec3, fine = down;
  const big = giantsBy(k, from.map((v, a) => v - base[a]! - 0.5) as Vec3, wide);
  for (let x = from[0]; x < from[0] + wide; x++) for (let y = from[1]; y < from[1] + wide; y++) for (let z = from[2]; z < from[2] + wide; z++) {
    const o = ((x - base[0]) * TILE + y - base[1]) * TILE + z - base[2];
    if (mask[o]) continue;
    const d = Math.max(0, Math.min(D_N - 1, Math.round((g.data[0]![o]! * g.scale[0]! - D_LO) / D_STEP))), rate = law.rate[d]!, n = hashCell(seed, 200 + q, x, y, z);
    expected += rate;
    let u = (n.hi + 0.5) / 4294967296 - (1 - rate + rate * rate / 2);
    if (u <= -rate * rate * rate) continue;
    // Poisson
    let p = exp(-rate), count = 0;
    for (u = (n.hi + 0.5) / 4294967296; u > p && count < 60; count++) { u -= p; p *= rate / (count + 1); }
    for (let i = 0; i < count; i++) {
      const name = child(n, i), v = uniform(name, 71) * rate, row = d * PARTS;
      let j = 0;
      while (j < PARTS - 1 && law.share[row + j]! < v) j++;
      const at: Vec3 = [x + uniform(name, 72) - 0.5, y + uniform(name, 73) - 0.5, z + uniform(name, 74) - 0.5];
      const s = 0.25;                      // the pull of second order lies on level 7
      rows.push({
        name, x: at.map((w, a) => w - cell[a]! * wide) as Vec3, p: drawnIn(big, at.map((w, a) => w - base[a]!) as Vec3, calmPull(k, at[0], at[1], at[2]), 0),
        p2: [sample(k.tide, 0, at[0] * s, at[1] * s, at[2] * s), sample(k.tide, 1, at[0] * s, at[1] * s, at[2] * s), sample(k.tide, 2, at[0] * s, at[1] * s, at[2] * s)],
        logM: law.logM[j]! + law.step * uniform(name, 75), speed: exp(LAW.growthSpread * Math.max(-2.6, Math.min(2.6, gauss(name))) - LAW.growthSpread ** 2 / 2), born: 0, slot: i,
        // its address: the cell of its own level nearest to it, inside the coarse cell it was drawn in
        cell: at.map((w, a) => { const c = [x, y, z][a]!; return c * fine + Math.max(0, Math.min(fine - 1, Math.floor((w - c + 0.5) * fine))); }) as Vec3,
      });
    }
  }
  const t = gather(level, cell, rows);
  t.expected = expected;
  if (level < DEEPEST) t.below = reachOf(k, from, wide, 1, true);
  return t;
}
/** Sum of uniforms: near enough to a normal draw, and the same everywhere. */
const gauss = (n: Name) => (uniform(n, 76) + uniform(n, 77) + uniform(n, 78) + uniform(n, 79) - 2) * 1.7320508;
