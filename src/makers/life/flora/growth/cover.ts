import * as det from '../../../../core/math/det';
import { Mesh, type Vector3, cross, len, scale, sub } from './kit';

type SquareMetres = number;
type Metres = number;
export interface Patch { faces: number[]; corners: number[]; middle: Vector3; drawnOut: boolean; slender: number; centres: Float64Array; offsets: Float64Array; index: Uint32Array }
export interface Paint { areaM2: SquareMetres; tint: Vector3 }

const CLOSE = 1e-4, MOST = 1e6, ROOM = 1.25;
const BORROWED = { share: 0.25, least: 24 };
const corner = (M: Mesh, face: number, k: number) => M.f.a[3 * face + k]!;
const get = (a: Float32Array, i: number): Vector3 => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];

function faceArea(M: Mesh, face: number): SquareMetres {
  const a = M.at(corner(M, face, 0));
  return len(cross(sub(M.at(corner(M, face, 1)), a), sub(M.at(corner(M, face, 2)), a))) / 2;
}

const mean = (all: readonly Vector3[]): Vector3 => scale(all.reduce((sum, p): Vector3 => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]], [0, 0, 0]), 1 / all.length);

function shaped(M: Mesh, faces: number[]): Patch {
  const corners = [...new Set(faces.flatMap(f => [0, 1, 2].map(k => corner(M, f, k))))], middle = mean(corners.map(i => M.at(i)));
  const stations = new Map<number, number[]>(), local = new Map(corners.map((c, i) => [c, i]));
  corners.forEach((c, i) => { const v = M.t.a[3 * c + 1]!, had = stations.get(v); if (had) had.push(i); else stations.set(v, [i]); });
  const drawnOut = stations.size > 1 && stations.size * 3 <= corners.length * 2 + 2, way: Vector3[] = [];
  const centres = new Float64Array(3 * corners.length), offsets = new Float64Array(3 * corners.length);
  for (const all of drawnOut ? [...stations].sort((p, q) => p[0] - q[0]).map(([, all]) => all) : [corners.map((_, i) => i)]) {
    const centre = drawnOut ? mean(all.map(i => M.at(corners[i]!))) : middle;
    way.push(centre);
    for (const i of all) { centres.set(sub(centre, middle), 3 * i); offsets.set(sub(M.at(corners[i]!), centre), 3 * i); }
  }
  const longM: Metres = way.reduce((sum, p, i) => i ? sum + len(sub(p, way[i - 1]!)) : 0, 0);
  const area = faces.reduce((sum, f) => sum + faceArea(M, f), 0);
  const index = Uint32Array.from(faces.flatMap(f => [0, 1, 2].map(k => local.get(corner(M, f, k))!)));
  return { faces, corners, middle, drawnOut, centres, offsets, index, slender: area > 0 && drawnOut ? longM * longM / area : 0 };
}

export function patchesOf(M: Mesh, of?: number): Map<number, Patch[]> {
  const parent = Int32Array.from({ length: M.nv }, (_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  for (let f = 0; f < M.nt; f++) for (const k of [1, 2]) parent[root(corner(M, f, k))] = root(corner(M, f, 0));
  const groups = new Map<number, Map<number, number[]>>();
  for (let f = 0; f < M.nt; f++) {
    const paint = M.m[f]!, key = root(corner(M, f, 0));
    if (of !== undefined && of !== paint) continue;
    let all = groups.get(paint);
    if (!all) groups.set(paint, all = new Map());
    const had = all.get(key);
    if (had) had.push(f); else all.set(key, [f]);
  }
  return new Map([...groups].map(([paint, all]) => [paint, [...all.values()].map(faces => shaped(M, faces))]));
}

function paintsOf(M: Mesh): Map<number, Paint> {
  const out = new Map<number, Paint>();
  for (let f = 0; f < M.nt; f++) {
    const area = faceArea(M, f);
    let paint = out.get(M.m[f]!);
    if (!paint) out.set(M.m[f]!, paint = { areaM2: 0, tint: [0, 0, 0] });
    paint.areaM2 += area;
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) paint.tint[k]! += area * M.c.a[3 * corner(M, f, q) + k]! / 3;
  }
  return out;
}

export const coverOf = (M: Mesh, paint: number): Paint => paintsOf(M).get(paint) ?? { areaM2: 0, tint: [0, 0, 0] };
const reachOf = (M: Mesh) => { let r = 0; for (let i = 0; i < M.nv; i++) r = Math.max(r, len(M.at(i))); return r; };

function borrowed(near: Mesh, paint: number, triangles: number): Patch[] {
  const all = patchesOf(near, paint).get(paint)!, each = all.reduce((sum, p) => sum + p.faces.length, 0) / all.length;
  return spread(all, Math.min(all.length, Math.max(1, Math.floor(triangles / each))));
}

function widened(p: Patch, wider: number): Float64Array {
  const all = wider > p.slender ? Math.sqrt(wider / Math.max(1, p.slender)) : 1, across = p.drawnOut ? wider / all : all;
  return p.offsets.map((d, i) => all * p.centres[i]! + across * d);
}
function areasOf(p: Patch, at: Float64Array): Float64Array {
  return Float64Array.from(p.faces, (_, f) => {
    const [a, b, c] = [3 * p.index[3 * f]!, 3 * p.index[3 * f + 1]!, 3 * p.index[3 * f + 2]!];
    const ux = at[b]! - at[a]!, uy = at[b + 1]! - at[a + 1]!, uz = at[b + 2]! - at[a + 2]!;
    const vx = at[c]! - at[a]!, vy = at[c + 1]! - at[a + 1]!, vz = at[c + 2]! - at[a + 2]!;
    return det.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  });
}

function widening(parts: readonly Patch[], areaM2: SquareMetres): number {
  const areaAt = (w: number) => parts.reduce((sum, p) => areasOf(p, widened(p, w)).reduce((s, a) => s + a, sum), 0);
  let low = 0, high = 1;
  while (areaAt(high) < areaM2 && high < MOST) { low = high; high *= 2; }
  while (high - low > CLOSE * high) { const mid = (low + high) / 2; if (areaAt(mid) < areaM2) low = mid; else high = mid; }
  return (low + high) / 2;
}

const spread = <T>(all: readonly T[], n: number): T[] => Array.from({ length: n }, (_, i) => all[Math.floor((i + 0.5) / n * all.length)]!);

function fitting(parts: readonly Patch[], wider: number, roomM: Metres): number {
  const fits = (w: number) => parts.every(p => {
    const at = widened(p, w);
    return p.corners.every((_, i) => det.hypot(at[3 * i]! + p.middle[0], at[3 * i + 1]! + p.middle[1], at[3 * i + 2]! + p.middle[2]) <= roomM);
  });
  if (wider <= 1 || fits(wider)) return wider;
  let low = 1, high = wider;
  while (high - low > 0.01 * high) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; }
  return low;
}

export type Sent = (paint: number) => Vector3;
function sharedOut(paints: Map<number, Paint>, had: ReadonlyMap<number, Patch[]>, sent: Sent): Map<number, Paint> {
  const here = [...paints].filter(([paint]) => had.has(paint)), gone = [...paints].filter(([paint]) => !had.has(paint));
  const all = (of: typeof here, k?: number) => of.reduce((sum, [paint, { areaM2, tint }]) => sum + (k === undefined ? areaM2 : tint[k]! * sent(paint)[k]!), 0);
  if (!here.length || !gone.length) return paints;
  const wider = 1 + all(gone) / all(here);
  return new Map(here.map(([paint, { areaM2, tint }]) => [paint, { areaM2: areaM2 * wider, tint: [0, 1, 2].map(k => tint[k]! * (1 + all(gone, k) / (all(here, k) || 1))) as Vector3 }]));
}

export function holdingCover(far: Mesh, near: Mesh, lost: 'borrowed' | { sharedOutBy: Sent } = 'borrowed'): Mesh {
  const out = new Mesh(), had = patchesOf(far), roomM = ROOM * Math.max(reachOf(near), reachOf(far)), budget = Math.max(BORROWED.least, BORROWED.share * far.nt);
  const wants = lost === 'borrowed' ? paintsOf(near) : sharedOut(paintsOf(near), had, lost.sharedOutBy);
  for (const [paint, want] of wants) {
    if (!(want.areaM2 > 0)) continue;
    const got = had.get(paint), from = got ? far : near, parts = got ?? borrowed(near, paint, budget);
    const wider = fitting(parts, widening(parts, want.areaM2), roomM), tints: Vector3 = [0, 0, 0], first = out.nv;
    let area = 0;
    for (const p of parts) {
      const at = widened(p, wider), base = out.nv, areas = areasOf(p, at);
      p.corners.forEach((c, i) => {
        const uv = get(from.t.a, c), [x, y, z] = p.middle;
        out.vert([at[3 * i]! + x, at[3 * i + 1]! + y, at[3 * i + 2]! + z], get(from.q.a, c), uv[0], uv[1], get(from.c.a, c), uv[2]);
      });
      areas.forEach((wide, f) => {
        out.tri(base + p.index[3 * f]!, base + p.index[3 * f + 1]!, base + p.index[3 * f + 2]!, paint);
        area += wide;
        for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) tints[k]! += wide * from.c.a[3 * p.corners[p.index[3 * f + q]!]! + k]! / 3;
      });
    }
    const tint = tints.map((t, k) => t > 0 ? want.tint[k]! / want.areaM2 / (t / area) : 1);
    for (let i = first; i < out.nv; i++) for (let k = 0; k < 3; k++) out.c.a[3 * i + k]! *= tint[k]!;
  }
  return out;
}
