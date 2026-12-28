// source: cloud/ground-close bf3e85e17 (stone.rs Parts::Block)
import { vnoise3d } from '../../universe/stream/noise';
import { randF32 } from '../../core/random/rng';
import type { Vector3 } from '../../core/matter/types';
import { ballMesh } from '../../engine/surface/ball';
import { packNormal } from '../../core/math/normal';

export const SHAPES = 8, PLANES = 12, BITES = 6;
const AXES = [0.72, 0.52] as const;
const EDGE = 0.03, GRAIN = 0.02;

interface Shape { half: Vector3; planes: { n: Vector3; d: number }[]; bites: { c: Vector3; r: number }[]; seed: number }
const unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function shape(seed: number): Shape {
  let i = 0;
  const u = () => randF32(seed + 1, 7001, i++, 0), j = (a: number) => a * (u() + u() - 1), dir = (): Vector3 => { const z = 2 * u() - 1, a = 2 * Math.PI * u(), q = Math.sqrt(1 - z * z); return [q * Math.cos(a), q * Math.sin(a), z]; };
  const b = Math.min(1, AXES[0] * (1 + 0.32 * (u() + u() - 1))), c = Math.min(b, AXES[1] * (1 + 0.45 * (u() + u() - 1))), half: Vector3 = [0.5, b / 2, c / 2], reach = (n: Vector3) => Math.hypot(n[0] * half[0], n[1] * half[1], n[2] * half[2]);
  const planes: Shape['planes'] = [0, 1, 2].flatMap(a => [-1, 1].map(s => ({ n: unit([(a === 0 ? s : 0) + j(0.34), (a === 1 ? s : 0) + j(0.34), (a === 2 ? s : 0) + j(0.34)]), d: half[a]! * (0.86 + 0.16 * u()) })));
  while (planes.length < PLANES) { const n = dir(); planes.push({ n, d: reach(n) * (0.86 + 0.34 * u()) }); }
  const bites = Array.from({ length: 2 + Math.floor(5 * u()) }, () => { const n = dir(), r = 0.45 + 1.3 * u(), l = reach(n) * (0.86 + 0.14 * u()) + r; return { c: [n[0] * l, n[1] * l, n[2] * l] as Vector3, r }; });
  return { half, planes, bites, seed };
}
export const LIBRARY: readonly Shape[] = Array.from({ length: SHAPES }, (_, i) => shape(i));

export function plainWay(s: Shape, d: Vector3): { r: number; n: Vector3 } {
  let r = 9, n: Vector3 = d;
  for (const p of s.planes) { const c = dot(p.n, d); if (c > 1e-3 && p.d / c < r) { r = p.d / c; n = p.n; } }
  for (const b of s.bites) { const m = dot(b.c, d), q = m * m - dot(b.c, b.c) + b.r * b.r, l = m - Math.sqrt(Math.max(q, 0)); if (m > 0 && q > 0 && l < r) { r = l; n = unit([b.c[0] - d[0] * l, b.c[1] - d[1] * l, b.c[2] - d[2] * l]); } }
  return { r, n };
}
const softer = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export function way(s: Shape, d: Vector3): number {
  let r = 9;
  for (const p of s.planes) { const c = dot(p.n, d); if (c > 1e-3) r = softer(r, p.d / c, EDGE); }
  for (const b of s.bites) { const m = dot(b.c, d), q = m * m - dot(b.c, b.c) + b.r * b.r; if (m > 0 && q > 0) r = softer(r, m - Math.sqrt(q), EDGE); }
  const skin = (f: number, salt: number) => vnoise3d(d[0] * r * f + 9.7, d[1] * r * f + 9.7, d[2] * r * f + 9.7, s.seed, salt) - 0.5;
  return r + GRAIN * skin(7, 11) + 0.4 * GRAIN * skin(19, 12);
}

/** Words a point: place, normal in one word, how near an edge. */
export const POINT_WORDS = 5;
export const pointsOf = (n: number): number => 10 * n * n + 2;
export function cut(n: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
  const { points, index } = ballMesh(n), words = new Uint32Array(SHAPES * points.length * POINT_WORDS), f = new Float32Array(words.buffer), e = 0.7 / n;
  LIBRARY.forEach((s, k) => points.forEach((d, i) => {
    const o = (k * points.length + i) * POINT_WORDS, a = unit(Math.abs(d[2]) < 0.9 ? [-d[1], d[0], 0] : [0, -d[2], d[1]]), b: Vector3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const at = (x: number, y: number): Vector3 => { const q = unit([d[0] + x * a[0] + y * b[0], d[1] + x * a[1] + y * b[1], d[2] + x * a[2] + y * b[2]]), r = way(s, q); return [q[0] * r, q[1] * r, q[2] * r]; };
    const p = at(0, 0), [r, l, u, v] = [at(e, 0), at(-e, 0), at(0, e), at(0, -e)], x = r.map((t, m) => t - l[m]!) as unknown as Vector3, y = u.map((t, m) => t - v[m]!) as unknown as Vector3;
    const m = unit([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]), side = dot(m, d) < 0 ? -1 : 1;
    f.set(p, o); words[o + 3] = packNormal([m[0] * side, m[1] * side, m[2] * side]);
    const mid = Math.hypot(...p), about = [r, l, u, v].reduce((t, q) => t + Math.hypot(...q) / 4, 0);
    f[o + 4] = Math.min(1, Math.max(0, (mid - about) / (e * mid) * 3));
  }));
  return { index, words };
}
export const SWELL = 1.06;

export const REACH = Math.max(...LIBRARY.flatMap(s => ballMesh(4).points.map(d => plainWay(s, d).r))) * SWELL + GRAIN;

/** For the shader: normal and distance of each plane, middle and radius of each bite (0: none). */
export const planesWgsl = (): string => `const STONE_PLANES = array<vec4f, ${SHAPES * PLANES}>(${LIBRARY.flatMap(s => s.planes.map(p => `vec4f(${[...p.n, p.d].map(x => x.toFixed(6)).join(', ')})`)).join(',\n  ')});
const STONE_BITES = array<vec4f, ${SHAPES * BITES}>(${LIBRARY.flatMap(s => Array.from({ length: BITES }, (_, i) => s.bites[i] ? `vec4f(${[...s.bites[i]!.c, s.bites[i]!.r].map(x => x.toFixed(6)).join(', ')})` : 'vec4f(0.0)')).join(',\n  ')});`;
