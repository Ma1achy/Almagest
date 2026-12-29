import { VtPrimKind } from './layout';
import type { VtPrimSource } from './prims';

type V3 = [number, number, number];

export interface CellPrimEntry {
  prim: VtPrimSource;
  ord: number;
}

export interface CellPrimPlan {
  entries: CellPrimEntry[];
  hiiBegin: number;
  hiiEnd: number;
}

interface PrimBound {
  p: VtPrimSource;
  ord: number;
  r0: number;
  kFp: number;
}

interface KdNode {
  items: PrimBound[];
  minOrd: number;
  left?: KdNode;
  right?: KdNode;
}

export const GROUP_MIN_PRIMS = 8;
const LEAF_MAX = 6;
const FLAT_LEAF_MAX = 32;
const LARGE_SHARE = 0.35;
// source: glow.wgsl vt_neb_add and vt_glow_add, sqrt(30 * 0.25)
const FP_GAUSS = Math.sqrt(7.5);

function halfDiag(p: VtPrimSource): number {
  const dx = Math.max(Math.abs(p.centre[0] - p.lo[0]), Math.abs(p.hi[0] - p.centre[0]));
  const dy = Math.max(Math.abs(p.centre[1] - p.lo[1]), Math.abs(p.hi[1] - p.centre[1]));
  const dz = Math.max(Math.abs(p.centre[2] - p.lo[2]), Math.abs(p.hi[2] - p.centre[2]));
  return Math.hypot(dx, dy, dz);
}

function fineShift(p: VtPrimSource): number {
  const r = p.rows?.[0];
  return r ? Math.hypot(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0) : 0;
}

function ellipsoidBound(p: VtPrimSource): { sigmaMax: number; trace: number } | null {
  const m = p.rows;
  if (!m || m.length < 3) return null;
  const r0 = m[0]!, r1 = m[1]!, r2 = m[2]!;
  const a00 = r0[0] ?? 0, a01 = r0[1] ?? 0, a02 = r0[2] ?? 0;
  const a10 = r1[0] ?? 0, a11 = r1[1] ?? 0, a12 = r1[2] ?? 0;
  const a20 = r2[0] ?? 0, a21 = r2[1] ?? 0, a22 = r2[2] ?? 0;
  const c0x = a11 * a22 - a12 * a21, c0y = a12 * a20 - a10 * a22, c0z = a10 * a21 - a11 * a20;
  const det = a00 * c0x + a01 * c0y + a02 * c0z;
  if (!(Math.abs(det) > 1e-30)) return null;
  const inv = 1 / det;
  const v0: V3 = [c0x * inv, c0y * inv, c0z * inv];
  const v1: V3 = [(a21 * a02 - a22 * a01) * inv, (a22 * a00 - a20 * a02) * inv, (a20 * a01 - a21 * a00) * inv];
  const v2: V3 = [(a01 * a12 - a02 * a11) * inv, (a02 * a10 - a00 * a12) * inv, (a00 * a11 - a01 * a10) * inv];
  const dot = (u: V3, v: V3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const g00 = dot(v0, v0), g11 = dot(v1, v1), g22 = dot(v2, v2);
  const g01 = Math.abs(dot(v0, v1)), g02 = Math.abs(dot(v0, v2)), g12 = Math.abs(dot(v1, v2));
  const eigUpper = Math.max(g00 + g01 + g02, g11 + g01 + g12, g22 + g02 + g12);
  const trace = a00 * a00 + a01 * a01 + a02 * a02 + a10 * a10 + a11 * a11 + a12 * a12 + a20 * a20 + a21 * a21 + a22 * a22;
  return { sigmaMax: Math.sqrt(eigUpper), trace };
}

export function primReachBound(p: VtPrimSource): { r0: number; kFp: number } {
  if (p.kind === VtPrimKind.CLOUD) {
    const e = ellipsoidBound(p);
    // source: screens.wgsl cloud_screen_meet, qq <= 30
    return { r0: e ? Math.sqrt(30) * e.sigmaMax : halfDiag(p), kFp: 0 };
  }
  if (p.kind === VtPrimKind.CLUSTER) {
    const e = ellipsoidBound(p);
    if (!e) return { r0: halfDiag(p), kFp: FP_GAUSS };
    // source: glow.wgsl vt_glow_soft, qq * soft <= 30 with soft = 1 / (1 + (0.25 / 3) * fp^2 * trace)
    return { r0: Math.sqrt(30) * e.sigmaMax, kFp: e.sigmaMax * Math.sqrt(2.5 * e.trace) };
  }
  if (p.kind === VtPrimKind.HII) {
    const pz = p.params?.[2] ?? 0;
    const sumSpread = Math.max(p.params2?.[0] ?? 0, p.params2?.[1] ?? 0, 0);
    // source: glow.wgsl vt_hii_glow (sqrt(6) * rMax <= sqrt(6) / 1.2 * e = 2.04124 * e; giant x <= 8 => 4/3 * wide)
    const r0 = p.params || p.params2 ? Math.max(2.05 * pz, Math.sqrt(30 * sumSpread)) : halfDiag(p);
    return { r0, kFp: FP_GAUSS };
  }
  if (p.kind === VtPrimKind.SUM) {
    const spread = Math.max(p.params?.[0] ?? 0, p.params?.[1] ?? 0, 0);
    return { r0: p.params ? Math.sqrt(30 * spread) : halfDiag(p), kFp: FP_GAUSS };
  }
  if (p.kind === VtPrimKind.SHELL) {
    // source: kinds/remnant/march.wgsl rm_shell, sqrt(10) / (5 / sqrt(3)) = sqrt(1.2) = 1.09545
    const base = p.params ? 1.15 * (p.params[2] ?? 0) : halfDiag(p);
    return { r0: base + fineShift(p), kFp: FP_GAUSS };
  }
  if (p.kind === VtPrimKind.PN) {
    const base = p.params ? (p.params[2] ?? 0) : halfDiag(p);
    return { r0: base + fineShift(p), kFp: FP_GAUSS };
  }
  if (p.kind === VtPrimKind.STUDY) {
    const base = p.params ? (p.params[2] ?? 0) : halfDiag(p);
    return { r0: base + fineShift(p), kFp: 0 };
  }
  return { r0: halfDiag(p), kFp: 0 };
}

function ballOf(items: readonly PrimBound[]): { centre: V3; r0: number; kFp: number; mask: number } {
  let lo0 = Infinity, lo1 = Infinity, lo2 = Infinity;
  let hi0 = -Infinity, hi1 = -Infinity, hi2 = -Infinity;
  for (const it of items) {
    const c = it.p.centre, r = it.r0;
    if (c[0] - r < lo0) lo0 = c[0] - r;
    if (c[1] - r < lo1) lo1 = c[1] - r;
    if (c[2] - r < lo2) lo2 = c[2] - r;
    if (c[0] + r > hi0) hi0 = c[0] + r;
    if (c[1] + r > hi1) hi1 = c[1] + r;
    if (c[2] + r > hi2) hi2 = c[2] + r;
  }
  const boxC: V3 = [Math.fround(0.5 * (lo0 + hi0)), Math.fround(0.5 * (lo1 + hi1)), Math.fround(0.5 * (lo2 + hi2))];
  const radiusFrom = (c: V3): number => {
    let most = 0;
    for (const it of items) {
      const dx = Math.fround(it.p.centre[0]) - c[0];
      const dy = Math.fround(it.p.centre[1]) - c[1];
      const dz = Math.fround(it.p.centre[2]) - c[2];
      const d = Math.hypot(dx, dy, dz) + it.r0;
      if (d > most) most = d;
    }
    return most;
  };
  let bestC = boxC;
  let bestR = radiusFrom(boxC);
  if (items.length >= 2) {
    let farA = items[0]!, maxA = -1;
    for (const it of items) {
      const d = Math.hypot(it.p.centre[0] - boxC[0], it.p.centre[1] - boxC[1], it.p.centre[2] - boxC[2]) + it.r0;
      if (d > maxA) { maxA = d; farA = it; }
    }
    let farB = items[0]!, maxB = -1;
    for (const it of items) {
      const d = Math.hypot(it.p.centre[0] - farA.p.centre[0], it.p.centre[1] - farA.p.centre[1], it.p.centre[2] - farA.p.centre[2]) + it.r0;
      if (d > maxB) { maxB = d; farB = it; }
    }
    const dx = farB.p.centre[0] - farA.p.centre[0];
    const dy = farB.p.centre[1] - farA.p.centre[1];
    const dz = farB.p.centre[2] - farA.p.centre[2];
    const dist = Math.hypot(dx, dy, dz);
    const shift = dist > 1e-12 ? 0.5 * (farB.r0 - farA.r0) / dist : 0;
    const diamC: V3 = [
      Math.fround(0.5 * (farA.p.centre[0] + farB.p.centre[0]) + shift * dx),
      Math.fround(0.5 * (farA.p.centre[1] + farB.p.centre[1]) + shift * dy),
      Math.fround(0.5 * (farA.p.centre[2] + farB.p.centre[2]) + shift * dz),
    ];
    const diamR = radiusFrom(diamC);
    if (diamR < bestR) { bestC = diamC; bestR = diamR; }
  }
  let kFp = 0, mask = 0;
  for (const it of items) {
    if (it.kFp > kFp) kFp = it.kFp;
    mask |= 1 << it.p.kind;
  }
  return {
    centre: bestC,
    r0: bestR * (1 + 1e-4) + 1e-5,
    kFp: kFp * (1 + 1e-4),
    mask,
  };
}

function buildKd(items: PrimBound[], leafMax: number): KdNode {
  if (items.length <= leafMax) {
    const ordered = [...items].sort((a, b) => a.ord - b.ord);
    return { items: ordered, minOrd: ordered[0]!.ord };
  }
  let min0 = Infinity, min1 = Infinity, min2 = Infinity;
  let max0 = -Infinity, max1 = -Infinity, max2 = -Infinity;
  for (const it of items) {
    const c = it.p.centre;
    if (c[0] < min0) min0 = c[0];
    if (c[1] < min1) min1 = c[1];
    if (c[2] < min2) min2 = c[2];
    if (c[0] > max0) max0 = c[0];
    if (c[1] > max1) max1 = c[1];
    if (c[2] > max2) max2 = c[2];
  }
  const s0 = max0 - min0, s1 = max1 - min1, s2 = max2 - min2;
  const span = Math.max(s0, s1, s2);
  if (!(span > 1e-6)) {
    const ordered = [...items].sort((a, b) => a.ord - b.ord);
    return { items: ordered, minOrd: ordered[0]!.ord };
  }
  const axis = s0 >= s1 && s0 >= s2 ? 0 : s1 >= s2 ? 1 : 2;
  const sorted = [...items].sort((a, b) => a.p.centre[axis]! - b.p.centre[axis]! || a.ord - b.ord);
  const mid = sorted.length >> 1;
  const left = buildKd(sorted.slice(0, mid), leafMax);
  const right = buildKd(sorted.slice(mid), leafMax);
  return { items, minOrd: Math.min(left.minOrd, right.minOrd), left, right };
}

function children4(node: KdNode, multiLevel: boolean): KdNode[] {
  if (!node.left || !node.right) return [node];
  if (!multiLevel) {
    const leaves: KdNode[] = [];
    const walk = (n: KdNode) => {
      if (!n.left || !n.right) leaves.push(n);
      else { walk(n.left); walk(n.right); }
    };
    walk(node);
    return leaves.sort((a, b) => a.minOrd - b.minOrd);
  }
  const out: KdNode[] = [];
  for (const child of [node.left, node.right]) {
    if (child.left && child.right) out.push(child.left, child.right);
    else out.push(child);
  }
  return out.sort((a, b) => a.minOrd - b.minOrd);
}

function emitGroup(node: KdNode, multiLevel: boolean, out: CellPrimEntry[]): void {
  const at = out.length;
  const b = ballOf(node.items);
  const header: VtPrimSource = {
    kind: VtPrimKind.GROUP,
    centre: b.centre,
    params: [b.r0, b.kFp, 0, b.mask],
    lo: b.centre,
    hi: b.centre,
  };
  out.push({ prim: header, ord: 0 });
  if (!node.left || !node.right || !multiLevel) {
    for (const it of node.items) out.push({ prim: it.p, ord: it.ord });
  } else {
    for (const child of children4(node, true)) emitGroup(child, true, out);
  }
  header.params![2] = out.length - at - 1;
}

function emitTier(tier: PrimBound[], edgeLocal: number, leafMax: number, multiLevel: boolean, out: CellPrimEntry[]): void {
  if (!tier.length) return;
  if (tier.length <= GROUP_MIN_PRIMS) {
    for (const it of tier) out.push({ prim: it.p, ord: it.ord });
    return;
  }
  const largeLimit = LARGE_SHARE * edgeLocal;
  const large: PrimBound[] = [], small: PrimBound[] = [];
  for (const it of tier) (it.r0 > largeLimit ? large : small).push(it);
  for (const it of large) out.push({ prim: it.p, ord: it.ord });
  if (small.length <= GROUP_MIN_PRIMS) {
    for (const it of small) out.push({ prim: it.p, ord: it.ord });
    return;
  }
  const root = buildKd(small, leafMax);
  const top = children4(root, multiLevel);
  if (top.length === 1) {
    const b = ballOf(root.items);
    if (b.r0 < 0.45 * edgeLocal) emitGroup(root, false, out);
    else for (const it of root.items) out.push({ prim: it.p, ord: it.ord });
    return;
  }
  for (const child of top) emitGroup(child, multiLevel, out);
}

function plainPlan(prims: readonly VtPrimSource[]): CellPrimPlan {
  const entries = prims.map((prim, ord) => ({ prim, ord }));
  let hiiBegin = entries.length, hiiEnd = 0;
  entries.forEach((e, i) => {
    if (e.prim.kind === VtPrimKind.HII) {
      if (i < hiiBegin) hiiBegin = i;
      hiiEnd = i + 1;
    }
  });
  return { entries, hiiBegin: hiiEnd ? hiiBegin : 0, hiiEnd };
}

function buildPlan(prims: readonly VtPrimSource[], edgeLocal: number, leafMax: number, multiLevel: boolean): CellPrimPlan {
  const entries: CellPrimEntry[] = [];
  const clouds: PrimBound[] = [], clusters: PrimBound[] = [], hii: PrimBound[] = [], rest: PrimBound[] = [], sums: PrimBound[] = [];
  prims.forEach((p, ord) => {
    if (p.kind === VtPrimKind.CAVITY) {
      entries.push({ prim: p, ord });
      return;
    }
    const { r0, kFp } = primReachBound(p);
    const item: PrimBound = { p, ord, r0, kFp };
    if (p.kind === VtPrimKind.CLOUD) clouds.push(item);
    else if (p.kind === VtPrimKind.CLUSTER) clusters.push(item);
    else if (p.kind === VtPrimKind.HII) hii.push(item);
    else if (p.kind === VtPrimKind.SUM) sums.push(item);
    else rest.push(item);
  });
  emitTier(clouds, edgeLocal, leafMax, multiLevel, entries);
  emitTier(clusters, edgeLocal, leafMax, multiLevel, entries);
  let hiiStart = entries.length;
  emitTier(hii, edgeLocal, leafMax, multiLevel, entries);
  let hiiStop = entries.length;
  emitTier(rest, edgeLocal, leafMax, multiLevel, entries);
  emitTier(sums, edgeLocal, leafMax, multiLevel, entries);
  const first = entries[0];
  if (first && first.prim.kind !== VtPrimKind.GROUP && first.ord !== 0) {
    const { r0, kFp } = primReachBound(first.prim);
    const b = ballOf([{ p: first.prim, ord: first.ord, r0, kFp }]);
    entries.unshift({
      prim: { kind: VtPrimKind.GROUP, centre: b.centre, params: [b.r0, b.kFp, 1, b.mask], lo: b.centre, hi: b.centre },
      ord: 0,
    });
    if (hiiStop > hiiStart) {
      if (hiiStart > 0) hiiStart += 1;
      hiiStop += 1;
    }
  }
  const hasHii = hiiStop > hiiStart;
  return { entries, hiiBegin: hasHii ? hiiStart : 0, hiiEnd: hasHii ? hiiStop : 0 };
}

export function orderCellPrims(prims: readonly VtPrimSource[], edgeLocal: number): CellPrimPlan {
  let nonCavity = 0;
  for (const p of prims) if (p.kind !== VtPrimKind.CAVITY) nonCavity++;
  if (nonCavity <= GROUP_MIN_PRIMS) return plainPlan(prims);
  const deep = buildPlan(prims, edgeLocal, LEAF_MAX, true);
  if (deep.entries.length <= 0xfff) return deep;
  const flat = buildPlan(prims, edgeLocal, FLAT_LEAF_MAX, false);
  if (flat.entries.length <= 0xfff) return flat;
  return plainPlan(prims);
}
