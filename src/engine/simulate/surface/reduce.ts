import { broken } from '../../../core/result';
import type { Made } from '../../../makers/shared/records/things';
import { facesOf } from '../solid/geometry/bodies';
import { cross, dot, len, sub, type Vector3 } from '../solid/geometry/vec';
import { partition } from './partition';

export interface MeshRows {
  stride: number;
  head?: number;
  keep: readonly number[];
  creaseCos?: number;
  merge?: (from: number, to: number) => void;
}

// source: projected disc area with one triangle per pixel.
export const triangleTarget = (radiusPx: number, available: number) => Math.min(available, Math.ceil(Math.PI * radiusPx ** 2));

export function compact(m: Made, rows: MeshRows, ids: number[], original?: number[]): Made {
  const { head = 0, stride } = rows, vertices = new Map<number, number>();
  const index = Uint32Array.from(ids, v => {
    if (!vertices.has(v)) vertices.set(v, vertices.size);
    return vertices.get(v)!;
  });
  const words = new Uint32Array(head + stride * vertices.size);
  words.set(m.words.subarray(0, head));
  for (const [v, i] of vertices) {
    if (original) original[i] = v;
    const at = head + stride * v;
    words.set(m.words.subarray(at, at + stride), head + i * stride);
  }
  return { index, words };
}

export function clusterIndices(m: Made, rows: MeshRows, limit = 128): number[][] {
  if (!Number.isInteger(limit) || limit < 1) broken('Give a positive number of triangles per cluster', RangeError);
  const { root, order } = partition(facesOf(m, rows.stride, rows.head), limit);
  const result: number[][] = [];
  function visit(node: typeof root) {
    if (node.left && node.right) { visit(node.left); visit(node.right); return; }
    const ids: number[] = [];
    for (let i = node.from; i < node.until; i++) {
      const t = order[i]! * 3;
      ids.push(m.index[t]!, m.index[t + 1]!, m.index[t + 2]!);
    }
    if (ids.length) result.push(ids);
  }
  visit(root);
  return result;
}

export function clusters(m: Made, rows: MeshRows, limit = 128): Made[] {
  return clusterIndices(m, rows, limit).map(ids => compact(m, rows, ids));
}

interface Edge { a: number; b: number; faces: number[] }
interface Collapse { from: number; to: number; cost: number; span: number }
type Triangle = [number, number, number];

// source: Garland and Heckbert, Surface Simplification Using Quadric Error Metrics (1997), restricted to endpoints.
export function addPlane(q: Float64Array, n: Vector3, p: Vector3) {
  const plane = [...n, -dot(n, p)];
  for (let i = 0, k = 0; i < 4; i++) for (let j = i; j < 4; j++) q[k++]! += plane[i]! * plane[j]!;
}
export function quadricCost(q: Float64Array, [x, y, z]: Vector3) {
  return Math.max(0, q[0]! * x * x + q[4]! * y * y + q[7]! * z * z + q[9]!
    + 2 * (q[1]! * x * y + q[2]! * x * z + q[3]! * x + q[5]! * y * z + q[6]! * y + q[8]! * z));
}

export function reduce(m: Made, rows: MeshRows, target: number, original?: number[], sourceFaces?: number[]): Made {
  const { stride, head = 0, keep, creaseCos = .5 } = rows, count = (m.words.length - head) / stride;
  if (!Number.isInteger(stride) || !Number.isInteger(head) || head < 0 || count < 0 || !Number.isInteger(count) ||
    stride < 3 || m.index.length % 3 || m.corners || keep.some(x => !Number.isInteger(x) || x < 3 || x >= stride) ||
    m.index.some(i => i >= count) || !(target >= 0))
    broken('Give indexed triangles with complete vertex rows and valid attribute columns');
  if (sourceFaces) sourceFaces.length = 0;
  if (m.index.length <= 3 * target) {
    if (sourceFaces) for (let i = 0; i < m.index.length; i += 3) sourceFaces.push(i / 3);
    return m;
  }
  const f = new Float32Array(m.words.buffer, m.words.byteOffset, m.words.length);
  const points = Array.from({ length: count }, (_, i): Vector3 => {
    const o = head + stride * i;
    return [f[o]!, f[o + 1]!, f[o + 2]!];
  });
  const normal = ([a, b, c]: Triangle) => cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
  const quadrics = points.map(() => new Float64Array(10)), locked = new Uint8Array(count);
  let triangles: Triangle[] = [];
  for (let i = 0; i < m.index.length; i += 3) {
    const t: Triangle = [m.index[i]!, m.index[i + 1]!, m.index[i + 2]!];
    const raw = normal(t), length = len(raw);
    if (!length) continue;
    const n = raw.map(x => x / length) as Vector3;
    for (const v of t) addPlane(quadrics[v]!, n, points[t[0]]!);
    triangles.push(t);
    sourceFaces?.push(i / 3);
  }
  while (triangles.length > target + 1) {
    const edges = new Map<number, Edge>(), adjacent = points.map(() => new Set<number>());
    const incident: number[][] = points.map(() => []), normals = triangles.map(normal);
    triangles.forEach((t, i) => {
      for (let j = 0; j < 3; j++) {
        const v = t[j]!, w = t[(j + 1) % 3]!;
        incident[v]!.push(i); adjacent[v]!.add(w); adjacent[w]!.add(v);
        const a = Math.min(v, w), b = Math.max(v, w), key = a * count + b;
        let e = edges.get(key);
        if (!e) edges.set(key, e = { a, b, faces: [] });
        e.faces.push(i);
      }
    });
    for (const { a, b, faces } of edges.values()) {
      const u = normals[faces[0]!]!, v = normals[faces[1]!]!;
      if (faces.length !== 2 || dot(u, v) <= creaseCos * len(u) * len(v)
        || keep.some(k => m.words[head + stride * a + k] !== m.words[head + stride * b + k])) locked[a] = locked[b] = 1;
    }
    const candidates: Collapse[] = [];
    for (const { a, b } of edges.values()) {
      if (locked[a] && locked[b]) continue;
      const d = sub(points[a]!, points[b]!), span = dot(d, d);
      for (const from of [a, b]) if (!locked[from]) {
        const to = from === a ? b : a, point = points[to]!;
        candidates.push({ from, to, span, cost: quadricCost(quadrics[from]!, point) + quadricCost(quadrics[to]!, point) });
      }
    }
    candidates.sort((a, b) => a.cost - b.cost || a.span - b.span || a.from - b.from || a.to - b.to);
    const touched = new Uint8Array(count), moves = new Map<number, number>();
    for (const { from, to } of candidates) {
      if (touched[from] || touched[to]) continue;
      const common = [...adjacent[from]!].filter(v => adjacent[to]!.has(v));
      if (common.length !== 2) continue;
      const folded = incident[from]!.some(i => {
        const t = triangles[i]!;
        if (t.includes(to)) return false;
        if (t.includes(common[0]!) && t.includes(common[1]!) &&
          incident[to]!.some(j => triangles[j]!.includes(common[0]!) && triangles[j]!.includes(common[1]!))) return true;
        return dot(normals[i]!, normal(t.map(v => v === from ? to : v) as Triangle)) <= 0;
      });
      if (folded) continue;
      moves.set(from, to);
      rows.merge?.(from, to);
      for (const v of [from, to]) for (const w of adjacent[v]!) touched[w] = 1;
      for (let i = 0; i < 10; i++) quadrics[to]![i]! += quadrics[from]![i]!;
      if (triangles.length - moves.size * 2 <= target + 1) break;
    }
    if (!moves.size) break;
    let kept = 0;
    triangles = triangles.map(t => t.map(v => moves.get(v) ?? v) as Triangle).filter(([a, b, c], i) => {
      if (a === b || b === c || c === a) return false;
      if (sourceFaces) sourceFaces[kept++] = sourceFaces[i]!;
      return true;
    });
    if (sourceFaces) sourceFaces.length = kept;
  }
  const reduced = compact(m, rows, triangles.flat(), original);
  if (m.parts) reduced.parts = m.parts;
  return reduced;
}

export function thin<T extends { size: number; lit: number }>(pieces: readonly T[], count: number,
  sample?: { fraction(): number; place(piece: T, index: number): T }): T[] {
  if (!Number.isInteger(count) || count < 1) broken('Keep at least one piece', RangeError);
  if (!sample && pieces.length <= count) return pieces.slice();
  const total = pieces.reduce((sum, p) => sum + p.size ** 2, 0);
  if (!total) return [];
  let j = 0, end = pieces[0]!.size ** 2;
  return Array.from({ length: count }, (_, i) => {
    const from = i / count * total, until = (i + 1) / count * total;
    const at = from + (until - from) * (sample?.fraction() ?? .5);
    let light = 0, cursor = from, chosen = j;
    while (cursor < until) {
      if (end <= cursor) { end += pieces[++j]!.size ** 2; continue; }
      const next = Math.min(until, end);
      if (cursor <= at) chosen = j;
      light += pieces[j]!.lit * (next - cursor);
      cursor = next;
    }
    const piece = { ...pieces[chosen]!, size: Math.sqrt(until - from), lit: light / (until - from) };
    return sample ? sample.place(piece, i) : piece;
  });
}
