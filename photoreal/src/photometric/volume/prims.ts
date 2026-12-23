/**
 * Compact primitives on nodes (BRICKS.md section 4.5): the Local Bubble
 * cavity and the named clouds (physics/dust/named-clouds.ts: the galaxy's
 * largest GMCs, plus the nearby complexes in a scene with the Sun). Each is
 * attached to every node, at every level, whose box its support overlaps,
 * because a span is a node at the read level, interior or leaf. A node's
 * cavities come first (vt_cavity stops at the first non-cavity). VtPrim
 * records are stored contiguously per node: VtNode.prims = first | count << 20.
 */
import { CLOUD_ROWS } from '../physics/dust/gas-maps';
import { VT_PRIM_FLOATS, VtNodeWord, VtPrimKind } from './layout';
import { packPrim, type VtTree } from './tree';

type V3 = [number, number, number];
/** What single precision leaves of a centre, as a prim's first row (vt_from_centre): the two add up to the real place. */
export const fineCentre = (c: V3): number[][] => [c.map(x => x - Math.fround(x)), [0, 0, 0], [0, 0, 0]];
export interface VtPrimSource { kind: number; centre: V3; rows?: number[][]; params?: number[]; params2?: number[]; lo: V3; hi: V3;
  /** Reaches this share of a node's edge further at every level: light spread over pixels, which grow with the nodes read. */
  pad?: number }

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

/** Named clouds from the gas maps' packed rows (gas-maps.ts packClouds). */
export function cloudPrims(rows: Float32Array, count: number, sun: V3 | null): VtPrimSource[] {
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
    const r = Math.sqrt(30) * Math.max(...sig);
    out.push({ kind: VtPrimKind.CLOUD, centre: c, rows: axes.map((a, i) => a.map(x => x / sig[i]!)), params: [tau0, beam, 0, 0],
      lo: [c[0] - r, c[1] - r, c[2] - r], hi: [c[0] + r, c[1] + r, c[2] + r] });
  }
  return out;
}

/** Attach prims to every node of a system's tree; returns the vt_prims buffer. */
export function attachPrims(tree: VtTree, system: number, prims: VtPrimSource[], base = 0): Float32Array {
  const sorted = [...prims].sort((a, b) => (a.kind === VtPrimKind.CAVITY ? 0 : 1) - (b.kind === VtPrimKind.CAVITY ? 0 : 1));
  const lists: number[][] = [];
  const { first, dims } = tree.roots[system]!;
  const visit = (n: number, cand: number[]) => {
    const { lo, edge } = tree.box(n);
    const here = cand.filter(i => {
      const p = sorted[i]!, e = (p.pad ?? 0) * edge;
      return p.lo[0] - e < lo[0] + edge && p.hi[0] + e > lo[0] && p.lo[1] - e < lo[1] + edge && p.hi[1] + e > lo[1] && p.lo[2] - e < lo[2] + edge && p.hi[2] + e > lo[2];
    });
    lists[n] = here;
    const c = tree.word(n, VtNodeWord.child);
    if (c && here.length) for (let o = 0; o < 8; o++) visit(c + o, here);
    else if (c) for (let o = 0; o < 8; o++) clear(c + o);
  };
  const clear = (n: number) => {
    lists[n] = [];
    const c = tree.word(n, VtNodeWord.child);
    if (c) for (let o = 0; o < 8; o++) clear(c + o);
  };
  const all = sorted.map((_, i) => i);
  for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(first + i, all);
  const total = lists.reduce((s, l) => s + (l?.length ?? 0), 0);
  if (base + total > 0x100000) throw new RangeError('vt prim offset exceeds 20 bits');
  const out = new Float32Array(Math.max(1, total) * VT_PRIM_FLOATS);
  let at = 0;
  for (let n = 0; n < tree.count; n++) {
    const l = lists[n]; if (!l) continue;
    if (l.length > 0xfff) throw new RangeError('vt prims: more than 4095 on one node');
    tree.setWord(n, VtNodeWord.prims, l.length ? (((at + base) & 0xfffff) | (l.length << 20)) >>> 0 : 0);
    for (const i of l) { const p = sorted[i]!; packPrim(out, at++, p); }
  }
  return out;
}
