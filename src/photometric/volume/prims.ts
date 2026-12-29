/**
 * Compact primitives on nodes (BRICKS.md section 4.5): the Local Bubble
 * cavity and the named clouds (physics/dust/named-clouds.ts: the galaxy's
 * largest GMCs, plus the nearby complexes in a scene with the Sun). Each is
 * attached to every node, at every level, whose box its support overlaps,
 * because a span is a node at the read level, interior or leaf. A node's
 * cavities come first (vt_cavity stops at the first non-cavity). VtPrim
 * records are stored contiguously per node: VtNode.prims = first | count << 20.
 */
import { MILKY_WAY } from '../milky-way';
import { CLOUD_ROWS } from '../physics/dust/gas-maps';
import { VT_PRIM_FLOATS, VtNodeWord, VtPrimKind } from './layout';
import { vtCellSize, vtVoxel } from './lattice';
import { packPrim, type VtTree } from './tree';

type V3 = [number, number, number];
/** What single precision leaves of a centre, as a prim's first row (vt_from_centre): the two add up to the real place. */
export const fineCentre = (c: V3): number[][] => [c.map(x => x - Math.fround(x)), [0, 0, 0], [0, 0, 0]];
export interface VtPrimSource { kind: number; centre: V3; rows?: number[][]; params?: number[]; params2?: number[]; lo: V3; hi: V3;
  /** An H II region as the merged light of a node counts it. */
  sum?: RegionLight;
  /** Reaches this share of a node's edge further at every level: light spread over pixels, which grow with the nodes read. */
  pad?: number;
  /** Half width (local units) of what its light and gas reach, a pixel's blur left out, where that is more than lo and hi say. */
  far?: number }
export interface RegionLight {
  at: V3;
  /** Line light by group (high-ion, hydrogen + continuum, [N II], [S II] and [O I]), then starlight, 1e6 Lsun r. */
  light: [number, number, number, number, number];
  /** Radius of its front, and that of its stars per axis, local units. */
  radius: number; core: number;
  /** Smallest footprint (local units) at which nothing but its light shows: no front of its own, no gas drawn into its cloud. */
  from: number;
  /** Whether it has rows of its own, so that it can be more than light. */
  own: boolean;
}

/** Local Bubble from the live clip rows (local-ism.ts localCavity, 8 floats). Null when off. */
// The solar layer (live clip.solar; density.ts solarLayer) rides on the cavity prim: rows[0].xyz,
// rows[1].x amplitudes per phase (H2, cold, warm, lifted: column through the layer), rows[1].y its
// plane z, rows[2].xyz the sech^2 heights. The sampler adds blend x layer x wall-scale detail.
export interface VtSolarLayer { amp: ArrayLike<number>; plane: number; heights: ArrayLike<number> }
export function cavityPrim(cav: ArrayLike<number>, solar?: VtSolarLayer): VtPrimSource | null {
  const s = solar ?? { amp: [0, 0, 0, 0], plane: 0, heights: [1, 1, 1] };
  const c: V3 = [cav[0]!, cav[1]!, cav[2]!], a = cav[3]!, h = [cav[4]!, cav[5]!, cav[6]!, cav[7]!];
  if (!(a > 0) || h[1]! >= 1) return null;
  const shell = h[3]! > 0 ? a * h[3]! : 0;
  const north = h[0]!, south = h[3]! > 0 ? h[2]! : h[0]!;
  // Support: the factor and the solar blend reach two in-plane radii, and the walls' shell.
  // The blend (and its wall-scale detail) depends on x, y only, so the support is the
  // whole column above and below (the attach clips it to the system's box).
  const r = 2 * a + shell, z = 1e6;
  return { kind: VtPrimKind.CAVITY, centre: c, params: [a, north, south, shell], params2: [h[1]!, shell, 0, 0],
    rows: [[s.amp[0]!, s.amp[1]!, s.amp[2]!], [s.amp[3]!, s.plane, 0], [s.heights[0]!, s.heights[1]!, s.heights[2]!]],
    lo: [c[0] - r, c[1] - r, c[2] - z], hi: [c[0] + r, c[1] + r, c[2] + z] };
}

/**
 * The structure added inside a near cloud starts at this share of its size (cube root of its sigmas): what is
 * wider is measured, and noise near the cloud's own size would change its mass (.8-1.2 at .7, .5-2.2 at 2).
 */
const NEAR_DETAIL = .7;
/** Named clouds from the gas maps' packed rows (gas-maps.ts packClouds); the last `near` are the clouds measured round the Sun. */
export function cloudPrims(rows: Float32Array, count: number, sun: V3 | null, near = 0): VtPrimSource[] {
  const out: VtPrimSource[] = [];
  for (let k = 0; k < count; k++) {
    const b = 4 * CLOUD_ROWS * k;
    const c: V3 = [rows[b]!, rows[b + 1]!, rows[b + 2]!], mass = rows[b + 3]!;
    const axes = [1, 2, 3].map(a => [rows[b + 4 * a]!, rows[b + 4 * a + 1]!, rows[b + 4 * a + 2]!]);
    const sig = [1, 2, 3].map(a => rows[b + 4 * a + 3]!);
    if (!(mass > 0) || sig.some(s => !(s > 0))) continue;
    // Column through a Gaussian of this mass: tau = mass / (2 pi s1 s2 s3) |d| e^(-q/2) / |M d|.
    const tau0 = mass / (2 * Math.PI * sig[0]! * sig[1]! * sig[2]!);
    // Detail below the measured envelope (live dv_cloud_hits): a 2 deg beam from the Sun.
    const beam = sun ? Math.tan(2 * Math.PI / 180) * Math.hypot(c[0] - sun[0], c[1] - sun[1], c[2] - sun[2]) : 1e20;
    // Near clouds stand for the layer's gas, atomic but for a tenth: hydrogen over dust as in its cold atomic gas,
    // within 2 % of the gas left out for them. The complexes are molecular.
    // The complexes, all within .6 kpc, keep their measured mass too; the generated ones further out only have a drawn one.
    const measured = k >= count - near, own = NEAR_DETAIL * Math.cbrt(sig[0]! * sig[1]! * sig[2]!);
    const complex = sun !== null && Math.hypot(c[0] - sun[0], c[1] - sun[1], c[2] - sun[2]) < .6 / MILKY_WAY.r0Kpc * Math.hypot(sun[0], sun[1]);
    const detail = measured ? own : complex ? Math.min(own, beam) : beam;
    const r = Math.sqrt(30) * Math.max(...sig);
    out.push({ kind: VtPrimKind.CLOUD, centre: c, rows: axes.map((a, i) => a.map(x => x / sig[i]!)), params: [tau0, detail, measured ? 1 : 0, 0],
      lo: [c[0] - r, c[1] - r, c[2] - r], hi: [c[0] + r, c[1] + r, c[2] + r] });
  }
  return out;
}

/** Squared width per axis of a region's line light: a uniform ball's. */
const BALL = 0.2;
/** The light of these regions in one record, for footprints up to `wide` (layout.ts, SUM). */
export function sumRecord(g: readonly RegionLight[], wide: number): VtPrimSource {
  const total = [0, 1, 2, 3, 4].map(k => g.reduce((a, r) => a + r.light[k]!, 0)), all = total[1]! || 1;
  const centre = [0, 1, 2].map(a => g.reduce((s, r) => s + r.light[1]! * r.at[a]!, 0) / all) as V3;
  const spread = (own: (r: RegionLight) => number, k: number) => g.reduce((s, r) => s + r.light[k]! * (own(r) + r.at.reduce((d, x, a) => d + (x - centre[a]!) ** 2, 0) / 3), 0) / (total[k]! || 1);
  const lines = spread(r => BALL * r.radius ** 2, 1), stars = spread(r => r.core ** 2, 4), e = Math.sqrt(30 * (Math.max(lines, stars) + 0.25 * wide ** 2));
  return { kind: VtPrimKind.SUM, centre, rows: [[total[0]! / all, 1, total[2]! / all], [total[3]! / all, total[4]!, 0], [0, 0, 0]], params: [lines, stars, e, all],
    lo: centre.map(x => x - e) as V3, hi: centre.map(x => x + e) as V3 };
}
/**
 * The light of regions that a node at this level cannot tell apart. A node is read at footprints from half its voxel up
 * (lattice.ts vtLevel), so regions in one cell of that size share a pixel. Their light adds up, line group by line group; it
 * sits at its own centre, as wide as it is spread. leaf: the node may be read at any finer footprint, so nothing is merged.
 */
export function regionSums(regions: readonly RegionLight[], level: number, leaf: boolean): { sums: VtPrimSource[]; kept: Set<RegionLight> } {
  const voxel = vtVoxel(level), cell = voxel / 2, kept = new Set<RegionLight>(), groups = new Map<string, RegionLight[]>();
  for (const r of regions) {
    if (r.own && (leaf || r.from > cell)) { kept.add(r); continue; }
    const key = leaf || r.radius > 3 * cell ? `one ${groups.size}` : r.at.map(x => Math.floor(x / cell)).join();
    const g = groups.get(key); if (g) g.push(r); else groups.set(key, [r]);
  }
  const sums = [...groups.values()].map(g => sumRecord(g, voxel));
  return { sums, kept };
}

/** Kinds whose order in a node's list does not matter to the march, and which lie in boxes there: most rays pass most of them by. */
const BOXED = new Set<number>([VtPrimKind.HII, VtPrimKind.SUM, VtPrimKind.SHELL, VtPrimKind.PN]);
/** Fewest prims a box is worth, and the share of a node's edge from which on a prim is its own box. */
const BOX_LEAST = 4, BOX_WIDE = 0.25;
/**
 * A node's list with boxes in it: a box stands before what it holds, params.x of them, boxes within it counted, and a ray that misses it
 * passes over those (vt_box_missed). What is not boxed keeps its order and comes first. `reach`: half width of a prim's light and gas.
 */
export function boxed(list: readonly VtPrimSource[], edge: number): VtPrimSource[] {
  const own = (p: VtPrimSource) => Math.max(p.far ?? 0, ...p.lo.map((x, a) => Math.max(p.centre[a]! - x, p.hi[a]! - p.centre[a]!)));
  const inBox = list.filter(p => BOXED.has(p.kind) && own(p) < BOX_WIDE * edge), held = new Set(inBox), out = list.filter(p => !held.has(p));
  const put = (g: VtPrimSource[]) => {
    const lo = [0, 1, 2].map(a => g.reduce((m, p) => Math.min(m, p.centre[a]! - own(p)), Infinity)), hi = [0, 1, 2].map(a => g.reduce((m, p) => Math.max(m, p.centre[a]! + own(p)), -Infinity));
    const centre = lo.map((x, a) => (x + hi[a]!) / 2) as V3, box: VtPrimSource = { kind: VtPrimKind.BOX, centre, rows: fineCentre(centre), lo: lo as V3, hi: hi as V3 }, at = out.push(box);
    if (g.length <= 2 * BOX_LEAST) out.push(...g); else for (const half of split(g)) for (const q of half.length > 2 * BOX_LEAST ? split(half) : [half]) put(q);
    // Single precision may round the half widths down.
    box.params = [out.length - at, ...lo.map((x, a) => (hi[a]! - x) / 2 * (1 + 1e-6))];
  };
  const split = (g: VtPrimSource[]) => {
    const wide = [0, 1, 2].map(a => { const c = g.map(p => p.centre[a]!); return Math.max(...c) - Math.min(...c); }), a = wide.indexOf(Math.max(...wide)), s = [...g].sort((p, q) => p.centre[a]! - q.centre[a]!), n = s.length >> 1;
    return [s.slice(0, n), s.slice(n)];
  };
  if (inBox.length < BOX_LEAST) return [...list];
  if (inBox.length > 2 * BOX_LEAST) for (const q of split(inBox)) put(q); else put(inBox);
  return out;
}

/** Share of a node's edge by which a cluster's light may spread for the footprints that read it (vt_glow_soft). */
const GLOW = 0.15;
/** Attach prims to every node of a system's tree; returns the vt_prims buffer. */
export function attachPrims(tree: VtTree, system: number, prims: VtPrimSource[], base = 0): Float32Array {
  const own = prims.filter(p => p.sum?.own !== false), regions = prims.flatMap(p => p.sum ? [p.sum] : []);
  const sorted = [...own].sort((a, b) => (a.kind === VtPrimKind.CAVITY ? 0 : 1) - (b.kind === VtPrimKind.CAVITY ? 0 : 1));
  const lists: number[][] = [], sums: VtPrimSource[] = [];
  // Merged light by level: the regions left whole, and which sums meet each cell of the lattice.
  const merged = new Map<string, { kept: Set<RegionLight>; cells: Map<string, number[]> }>();
  const mergedAt = (level: number, leaf: boolean) => {
    const key = `${level} ${leaf}`, had = merged.get(key); if (had) return had;
    const { sums: add, kept } = regionSums(regions, level, leaf), cells = new Map<string, number[]>(), edge = vtCellSize(level);
    for (const p of add) {
      const i = -sums.push(p), a = p.lo.map(x => Math.floor(x / edge)), b = p.hi.map(x => Math.floor(x / edge));
      for (let z = a[2]!; z <= b[2]!; z++) for (let y = a[1]!; y <= b[1]!; y++) for (let x = a[0]!; x <= b[0]!; x++) { const c = `${x},${y},${z}`, l = cells.get(c); if (l) l.push(i); else cells.set(c, [i]); }
    }
    const made = { kept, cells }; merged.set(key, made); return made;
  };
  const { first, dims } = tree.roots[system]!;
  const visit = (n: number, cand: number[]) => {
    const { lo, edge } = tree.box(n);
    const here = cand.filter(i => {
      const p = sorted[i]!;
      const m = (p.kind === VtPrimKind.CLUSTER ? GLOW : p.pad ?? 0) * edge;
      return [0, 1, 2].every(k => p.lo[k]! - m < lo[k]! + edge && p.hi[k]! + m > lo[k]!);
    });
    const c = tree.word(n, VtNodeWord.child), m = regions.length ? mergedAt(tree.level(n), !c) : null;
    // The sums after the rest: a node's cavities come first. They count from -1 down.
    lists[n] = m ? [...here.filter(i => { const s = sorted[i]!.sum; return !s || m.kept.has(s); }), ...(m.cells.get(tree.cell(n).join()) ?? [])] : here;
    if (c && (here.length || regions.length)) for (let o = 0; o < 8; o++) visit(c + o, here);
    else if (c) for (let o = 0; o < 8; o++) clear(c + o);
  };
  const clear = (n: number) => {
    lists[n] = [];
    const c = tree.word(n, VtNodeWord.child);
    if (c) for (let o = 0; o < 8; o++) clear(c + o);
  };
  const all = sorted.map((_, i) => i);
  for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(first + i, all);
  const full = lists.map((l, n) => l && boxed(l.map(i => i < 0 ? sums[-1 - i]! : sorted[i]!), tree.box(n).edge));
  const total = full.reduce((s, l) => s + (l?.length ?? 0), 0);
  if (base + total > 0x100000) throw new RangeError('vt prim offset exceeds 20 bits');
  const out = new Float32Array(Math.max(1, total) * VT_PRIM_FLOATS);
  let at = 0;
  for (let n = 0; n < tree.count; n++) {
    const l = full[n]; if (!l) continue;
    if (l.length > 0xfff) throw new RangeError('vt prims: more than 4095 on one node');
    tree.setWord(n, VtNodeWord.prims, l.length ? (((at + base) & 0xfffff) | (l.length << 20)) >>> 0 : 0);
    for (const p of l) packPrim(out, at++, p);
  }
  return out;
}
