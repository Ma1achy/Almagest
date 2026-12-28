import type { Made } from '../../../shared/records/things';
import { packNormal } from '../../../../core/math/normal';
import { f32ToF16Bits } from '../../../cosmos/galaxy/types';
import type { LaidMesh, Rows, Vector3 } from './scene';

type Metres = number;

export const MOST_MATS = 6;
export const WORDS = 6;
export interface Part {
  mesh: number;
  m?: Rows;
  tint?: Vector3;
}
export interface Corners {
  p: number[];
  n: number[];
  uv: number[];
  c: number[];
  mat: number[];
  index: number[];
  s: number[];
  data?: ArrayLike<number>;
}

export const placeOn = (m: Rows, x: number, y: number, z: number): [number, number, number] => [
  m[0]! * x + m[1]! * y + m[2]! * z + m[3]!,
  m[4]! * x + m[5]! * y + m[6]! * z + m[7]!,
  m[8]! * x + m[9]! * y + m[10]! * z + m[11]!,
];

function turnOn(m: Rows, x: number, y: number, z: number): [number, number, number] {
  const a = [m[0]!, m[4]!, m[8]!];
  const b = [m[1]!, m[5]!, m[9]!];
  const c = [m[2]!, m[6]!, m[10]!];
  const x3 = (p: number[], q: number[]) => [
    p[1]! * q[2]! - p[2]! * q[1]!,
    p[2]! * q[0]! - p[0]! * q[2]!,
    p[0]! * q[1]! - p[1]! * q[0]!,
  ];
  const bc = x3(b, c);
  const ca = x3(c, a);
  const ab = x3(a, b);
  const v = [0, 1, 2].map(i => bc[i]! * x + ca[i]! * y + ab[i]! * z);
  const s = ab[0]! * c[0]! + ab[1]! * c[1]! + ab[2]! * c[2]! < 0 ? -1 : 1;
  const l = s * Math.hypot(...v) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
}

export function matsOf(meshes: readonly LaidMesh[]): number[] {
  const area = new Map<number, number>();
  for (const M of meshes) {
    for (let i = 0; i < M.triangles; i++) {
      area.set(M.m[i]!, (area.get(M.m[i]!) ?? 0) + 1);
    }
  }
  return [...area.keys()].sort((a, b) => area.get(b)! - area.get(a)! || a - b).slice(0, MOST_MATS);
}

export function gather(
  meshes: readonly LaidMesh[],
  parts: readonly Part[],
  mats: readonly number[] = matsOf(parts.map(q => meshes[q.mesh]!))
): Corners {
  const o: Corners = { p: [], n: [], uv: [], c: [], mat: [], index: [], s: [] };
  for (const { mesh, m, tint: t = [1, 1, 1] } of parts) {
    const M = meshes[mesh]!;
    const twin = new Map<number, number>();
    for (let i = 0; i < M.triangles; i++) {
      const k = Math.max(0, mats.indexOf(M.m[i]!));
      for (let c = 0; c < 3; c++) {
        const v = M.f[3 * i + c]!;
        const key = v * MOST_MATS + k;
        let w = twin.get(key);
        if (w === undefined) {
          w = o.mat.length;
          twin.set(key, w);
          const a = 3 * v;
          const [x, y, z] = [M.p[a]!, M.p[a + 1]!, M.p[a + 2]!];
          const [nx, ny, nz] = [M.n[a]!, M.n[a + 1]!, M.n[a + 2]!];
          o.p.push(...(m ? placeOn(m, x, y, z) : [x, y, z]));
          o.n.push(...(m ? turnOn(m, nx, ny, nz) : [nx, ny, nz]));
          o.uv.push(M.t[a]!, M.t[a + 1]!);
          o.c.push(M.c[a]! * t[0], M.c[a + 1]! * t[1], M.c[a + 2]! * t[2], M.t[a + 2]!);
          o.mat.push(k);
          o.s.push(M.s?.[v] ?? 1);
        }
        o.index.push(w);
      }
    }
  }
  const own = parts.length === 1 && meshes[parts[0]!.mesh]!.data;
  if (own) o.data = own;
  return o;
}

export function coarser(o: Corners, cellM: Metres): Corners {
  const at = new Map<string, number>();
  const to = new Int32Array(o.mat.length);
  const r: Corners = {
    p: [], n: [], uv: [], c: [], mat: [], index: [], s: [],
    ...(o.data && { data: o.data }),
  };
  const many: number[] = [];
  const way = (v: number) => (v > 0.5 ? 1 : v < -0.5 ? -1 : 0);
  for (let i = 0; i < o.mat.length; i++) {
    const a = 3 * i;
    const cx = Math.floor(o.p[a]! / cellM);
    const cy = Math.floor(o.p[a + 1]! / cellM);
    const cz = Math.floor(o.p[a + 2]! / cellM);
    const key = `${cx},${cy},${cz},${o.mat[i]},${way(o.n[a]!)}${way(o.n[a + 1]!)}${way(o.n[a + 2]!)}`;
    let k = at.get(key);
    if (k === undefined) {
      k = r.mat.length;
      at.set(key, k);
      r.p.push(0, 0, 0);
      r.n.push(0, 0, 0);
      r.uv.push(o.uv[2 * i]!, o.uv[2 * i + 1]!);
      r.c.push(0, 0, 0, 0);
      r.mat.push(o.mat[i]!);
      r.s.push(0);
      many.push(0);
    }
    to[i] = k;
    many[k]!++;
    r.s[k]! += o.s[i]!;
    for (let c = 0; c < 3; c++) {
      r.p[3 * k + c]! += o.p[a + c]!;
      r.n[3 * k + c]! += o.n[a + c]!;
    }
    for (let c = 0; c < 4; c++) {
      if (o.data && c !== 1 && c !== 3) r.c[4 * k + c] = o.c[4 * i + c]!;
      else r.c[4 * k + c]! += o.c[4 * i + c]!;
    }
  }
  many.forEach((m, k) => {
    r.s[k]! /= m;
    const l = Math.hypot(r.n[3 * k]!, r.n[3 * k + 1]!, r.n[3 * k + 2]!);
    if (l < 1e-6) r.n[3 * k + 2] = 1;
    for (let c = 0; c < 3; c++) {
      r.p[3 * k + c]! /= m;
      if (l >= 1e-6) r.n[3 * k + c]! /= l;
    }
    for (let c = 0; c < 4; c++) {
      if (!o.data || c === 1 || c === 3) r.c[4 * k + c]! /= m;
    }
  });
  const seen = new Set<string>();
  for (let t = 0; t < o.index.length; t += 3) {
    const a = to[o.index[t]!]!;
    const b = to[o.index[t + 1]!]!;
    const c = to[o.index[t + 2]!]!;
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((x, y) => x - y).join();
    if (seen.has(key)) continue;
    seen.add(key);
    r.index.push(a, b, c);
  }
  return r;
}

export function spanOf(o: Corners): Metres {
  let s = 0;
  for (let c = 0; c < 3; c++) {
    let a = Infinity;
    let b = -Infinity;
    for (let i = c; i < o.p.length; i += 3) {
      a = Math.min(a, o.p[i]!);
      b = Math.max(b, o.p[i]!);
    }
    s = Math.max(s, b - a);
  }
  return s || 1;
}

export function pack(o: Corners, skied = false): Made {
  const own = o.data?.length ?? 0;
  const n = o.mat.length;
  const words = new Uint32Array(own + n * WORDS);
  const f = new Float32Array(words.buffer);
  const byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1));
  const half = (x: number) => f32ToF16Bits(x) & 0xffff;
  for (let i = 0; i < n; i++) {
    const w = own + i * WORDS;
    const p = 3 * i;
    const c = 4 * i;
    f[w] = o.p[p]!;
    f[w + 1] = o.p[p + 1]!;
    f[w + 2] = o.p[p + 2]!;
    const way = packNormal([o.n[p]!, o.n[p + 1]!, o.n[p + 2]!]);
    const short = (v: number) => Math.round((v << 16 >> 16) / 32767 * 2047) & 4095;
    words[w + 3] = skied ? (short(way) | short(way >>> 16) << 12 | byte(o.s[i]!) << 24) >>> 0 : way;
    words[w + 4] = (half(o.uv[2 * i]!) | half(o.uv[2 * i + 1]!) << 16) >>> 0;
    const alpha5 = Math.round(31 * Math.min(Math.max(o.c[c + 3]!, 0), 1));
    words[w + 5] = (
      byte(o.c[c]! / 2)
      | byte(o.c[c + 1]! / 2) << 8
      | byte(o.c[c + 2]! / 2) << 16
      | (alpha5 | o.mat[i]! << 5) << 24
    ) >>> 0;
  }
  if (o.data) words.set(o.data);
  return { index: Uint32Array.from(o.index, i => i + own / WORDS), words };
}
