/** Meshes of a laid scene as words for the shader, whole or coarser. */
import type { Made } from '../../engine/kind';
import { packNormal } from '../../engine/surface/ball';
import { f32ToF16Bits } from '../../photometric/types';
import type { LaidMesh, Rows, V3 } from './scene';

/** Most materials of one shape, and words a corner. */
export const MOST_MATS = 6, WORDS = 6;
/** One mesh, or several small ones put together. */
export interface Part { mesh: number; m?: Rows; tint?: V3 }
/** Corners with one material each. */
export interface Corners { p: number[]; n: number[]; uv: number[]; c: number[]; mat: number[]; index: number[]; /** Share of the sky. */ s: number[]; /** Of a coded mesh (scene.ts). */ data?: ArrayLike<number>; /** The same corners at the later moments of its beat. */ later?: { p: number[]; n: number[] }[] }

export const placeOn = (m: Rows, x: number, y: number, z: number): [number, number, number] => [m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[4]! * x + m[5]! * y + m[6]! * z + m[7]!, m[8]! * x + m[9]! * y + m[10]! * z + m[11]!];
/** Normals go by the other three sides of the matrix: right also where it is stretched or leans. */
function turnOn(m: Rows, x: number, y: number, z: number): [number, number, number] {
  const a = [m[0]!, m[4]!, m[8]!], b = [m[1]!, m[5]!, m[9]!], c = [m[2]!, m[6]!, m[10]!], x3 = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!], bc = x3(b, c), ca = x3(c, a), ab = x3(a, b);
  const v = [0, 1, 2].map(i => bc[i]! * x + ca[i]! * y + ab[i]! * z), s = ab[0]! * c[0]! + ab[1]! * c[1]! + ab[2]! * c[2]! < 0 ? -1 : 1, l = s * Math.hypot(...v) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
}
/** Materials of these meshes, the commonest first: the ball that stands for a shape from afar is made of it. */
export function matsOf(meshes: readonly LaidMesh[]): number[] {
  const area = new Map<number, number>();
  for (const M of meshes) for (let i = 0; i < M.triangles; i++) area.set(M.m[i]!, (area.get(M.m[i]!) ?? 0) + 1);
  return [...area.keys()].sort((a, b) => area.get(b)! - area.get(a)! || a - b).slice(0, MOST_MATS);
}
/** `mats`: the materials in the order of the shape's; left out: by how much there is of each. */
export function gather(meshes: readonly LaidMesh[], parts: readonly Part[], mats: readonly number[] = matsOf(parts.map(q => meshes[q.mesh]!))): Corners {
  const o: Corners = { p: [], n: [], uv: [], c: [], mat: [], index: [], s: [] };
  for (const { mesh, m, tint: t = [1, 1, 1] } of parts) {
    const M = meshes[mesh]!, twin = new Map<number, number>();
    for (let i = 0; i < M.triangles; i++) {
      const k = Math.max(0, mats.indexOf(M.m[i]!));
      for (let c = 0; c < 3; c++) {
        // A corner between two materials is two corners.
        const v = M.f[3 * i + c]!, key = v * MOST_MATS + k; let w = twin.get(key);
        if (w === undefined) {
          w = o.mat.length; twin.set(key, w); const a = 3 * v, [x, y, z] = [M.p[a]!, M.p[a + 1]!, M.p[a + 2]!], [nx, ny, nz] = [M.n[a]!, M.n[a + 1]!, M.n[a + 2]!];
          o.p.push(...m ? placeOn(m, x, y, z) : [x, y, z]); o.n.push(...m ? turnOn(m, nx, ny, nz) : [nx, ny, nz]);
          o.uv.push(M.t[a]!, M.t[a + 1]!); o.c.push(M.c[a]! * t[0], M.c[a + 1]! * t[1], M.c[a + 2]! * t[2], M.t[a + 2]!); o.mat.push(k); o.s.push(M.s?.[v] ?? 1);
        }
        o.index.push(w);
      }
    }
  }
  const own = parts.length === 1 && meshes[parts[0]!.mesh]!.data; if (own) o.data = own;
  return o;
}
/** Coarser: corners of one material that look the same way and lie in one cell become one, and triangles that have lost a side go. */
export function coarser(o: Corners, cell: number): Corners {
  const at = new Map<string, number>(), to = new Int32Array(o.mat.length), r: Corners = { p: [], n: [], uv: [], c: [], mat: [], index: [], s: [], ...o.data && { data: o.data } }, many: number[] = [], way = (v: number) => v > 0.5 ? 1 : v < -0.5 ? -1 : 0;
  for (let i = 0; i < o.mat.length; i++) {
    const a = 3 * i, key = `${Math.floor(o.p[a]! / cell)},${Math.floor(o.p[a + 1]! / cell)},${Math.floor(o.p[a + 2]! / cell)},${o.mat[i]},${way(o.n[a]!)}${way(o.n[a + 1]!)}${way(o.n[a + 2]!)}`; let k = at.get(key);
    if (k === undefined) { k = r.mat.length; at.set(key, k); r.p.push(0, 0, 0); r.n.push(0, 0, 0); r.uv.push(o.uv[2 * i]!, o.uv[2 * i + 1]!); r.c.push(0, 0, 0, 0); r.mat.push(o.mat[i]!); r.s.push(0); many.push(0); }
    to[i] = k; many[k]!++; r.s[k]! += o.s[i]!;
    for (let c = 0; c < 3; c++) { r.p[3 * k + c]! += o.p[a + c]!; r.n[3 * k + c]! += o.n[a + c]!; }
    // Of a code the first is kept: brightness and openness are mixed, the rest cannot be.
    for (let c = 0; c < 4; c++) if (o.data && c !== 1 && c !== 3) r.c[4 * k + c] = o.c[4 * i + c]!; else r.c[4 * k + c]! += o.c[4 * i + c]!;
  }
  many.forEach((m, k) => { r.s[k]! /= m; const l = Math.hypot(r.n[3 * k]!, r.n[3 * k + 1]!, r.n[3 * k + 2]!); if (l < 1e-6) r.n[3 * k + 2] = 1; for (let c = 0; c < 3; c++) { r.p[3 * k + c]! /= m; if (l >= 1e-6) r.n[3 * k + c]! /= l; } for (let c = 0; c < 4; c++) if (!o.data || c === 1 || c === 3) r.c[4 * k + c]! /= m; });
  if (o.later) r.later = o.later.map(q => {
    const p = new Array<number>(r.p.length).fill(0), n = new Array<number>(r.p.length).fill(0); for (let i = 0; i < to.length; i++) for (let c = 0; c < 3; c++) { p[3 * to[i]! + c]! += q.p[3 * i + c]!; n[3 * to[i]! + c]! += q.n[3 * i + c]!; }
    many.forEach((m, k) => { const l = Math.hypot(n[3 * k]!, n[3 * k + 1]!, n[3 * k + 2]!); for (let c = 0; c < 3; c++) { p[3 * k + c]! /= m; n[3 * k + c] = l < 1e-6 ? r.n[3 * k + c]! : n[3 * k + c]! / l; } }); return { p, n };
  });
  const seen = new Set<string>();
  for (let t = 0; t < o.index.length; t += 3) { const a = to[o.index[t]!]!, b = to[o.index[t + 1]!]!, c = to[o.index[t + 2]!]!; if (a === b || b === c || a === c) continue; const key = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(key)) continue; seen.add(key); r.index.push(a, b, c); }
  return r;
}
/** Length of its longest side, m. */
export function spanOf(o: Corners): number { let s = 0; for (let c = 0; c < 3; c++) { let a = Infinity, b = -Infinity; for (let i = c; i < o.p.length; i += 3) { a = Math.min(a, o.p[i]!); b = Math.max(b, o.p[i]!); } s = Math.max(s, b - a); } return s || 1; }
/** Place, normal, uv, colour with openness, and which of the shape's materials (laid.wgsl); then place and normal at each later moment of its beat. `skied`: the normal in 12 bits each way, and the share of the sky in 8. */
export function pack(o: Corners, skied = false): Made {
  // What is its own comes first, as if it were corners that no triangle has.
  const own = o.data?.length ?? 0, n = o.mat.length, later = o.later ?? [], each = WORDS + 4 * later.length, words = new Uint32Array(own + n * each), f = new Float32Array(words.buffer), byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1)), half = (x: number) => f32ToF16Bits(x) & 0xffff;
  for (let i = 0; i < n; i++) {
    const w = own + i * each, p = 3 * i, c = 4 * i;
    f[w] = o.p[p]!; f[w + 1] = o.p[p + 1]!; f[w + 2] = o.p[p + 2]!;
    const way = packNormal([o.n[p]!, o.n[p + 1]!, o.n[p + 2]!]), short = (v: number) => Math.round((v << 16 >> 16) / 32767 * 2047) & 4095;
    words[w + 3] = skied ? (short(way) | short(way >>> 16) << 12 | byte(o.s[i]!) << 24) >>> 0 : way;
    words[w + 4] = (half(o.uv[2 * i]!) | half(o.uv[2 * i + 1]!) << 16) >>> 0;
    // Colours 0 to 2 as the old file kept them; openness in five bits, the material in three.
    words[w + 5] = (byte(o.c[c]! / 2) | byte(o.c[c + 1]! / 2) << 8 | byte(o.c[c + 2]! / 2) << 16 | (Math.round(31 * Math.min(Math.max(o.c[c + 3]!, 0), 1)) | o.mat[i]! << 5) << 24) >>> 0;
    later.forEach((q, k) => { const v = w + WORDS + 4 * k; f[v] = q.p[p]!; f[v + 1] = q.p[p + 1]!; f[v + 2] = q.p[p + 2]!; words[v + 3] = packNormal([q.n[p]!, q.n[p + 1]!, q.n[p + 2]!]); });
  }
  if (o.data) words.set(o.data);
  return { index: Uint32Array.from(o.index, i => i + own / each), words };
}
