// The old maker's own text (cloud/living-places adea8756b, photoreal/tools/objects/living-ground/kit.ts): only where it imports from is changed, and the writing of a scene to disk is left out. Do not edit; ask it from outside.
// Meshes, placements and the scene file read by draw/. z is up; metres.
import { type V3, Rand, basis, cross, dot, mad, scale, sub, unit } from './core';
export { type V3, Rand, basis, cross, dot, mad, scale, sub, unit };
export { add, len, mix, sat, smooth, clamp, hash4, noise } from './core';
export const TAU = 2 * Math.PI, GOLD = 2.399963;

/** Growing list of numbers in one typed array. */
class Nums { a = new Float32Array(256); n = 0; push3(x: number, y: number, z: number): void { if (this.n + 3 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; } get(): Float32Array { return this.a.subarray(0, this.n); } }
/** Triangles with smooth normals, leaf or bark coordinates, colour factors (1 = as the material) and an openness 0..1 to the sky. */
export class Mesh {
  p = new Nums(); q = new Nums(); t = new Nums(); c = new Nums(); o = new Nums(); f = new Nums(); m: number[] = []; nv = 0;
  vert(p: V3, n: V3, u: number, v: number, col: V3 = [1, 1, 1], open = 1): number { this.p.push3(p[0], p[1], p[2]); this.q.push3(n[0], n[1], n[2]); this.t.push3(u, v, open); this.c.push3(col[0], col[1], col[2]); return this.nv++; }
  tri(a: number, b: number, c: number, mat: number): void { this.f.push3(a, b, c); this.m.push(mat); }
  get nt(): number { return this.m.length; }
  at(i: number): V3 { return [this.p.a[3 * i]!, this.p.a[3 * i + 1]!, this.p.a[3 * i + 2]!]; }
  /** Area of the triangles whose material passes. */
  area(pass: (m: number) => boolean): number { let s = 0; for (let i = 0; i < this.nt; i++) { if (!pass(this.m[i]!)) continue; const a = this.at(this.f.a[3 * i]!), b = this.at(this.f.a[3 * i + 1]!), c = this.at(this.f.a[3 * i + 2]!), k = cross(sub(b, a), sub(c, a)); s += Math.hypot(k[0], k[1], k[2]) / 2; } return s; }
  add(o: Mesh, m: Affine, col: V3 = [1, 1, 1]): void {
    const b = this.nv, n = o.nv; for (let i = 0; i < n; i++) { const j = 3 * i; this.vert(at(m, [o.p.a[j]!, o.p.a[j + 1]!, o.p.a[j + 2]!]), turn(m, [o.q.a[j]!, o.q.a[j + 1]!, o.q.a[j + 2]!]), o.t.a[j]!, o.t.a[j + 1]!, [o.c.a[j]! * col[0], o.c.a[j + 1]! * col[1], o.c.a[j + 2]! * col[2]], o.t.a[j + 2]!); }
    for (let i = 0; i < o.nt; i++) this.tri(b + o.f.a[3 * i]!, b + o.f.a[3 * i + 1]!, b + o.f.a[3 * i + 2]!, o.m[i]!);
  }
}
/** Rows of a 3 x 4 matrix. */
export type Affine = number[];
export const UNIT: Affine = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const frame = (x: V3, y: V3, z: V3, o: V3, s = 1): Affine => [x[0] * s, y[0] * s, z[0] * s, o[0], x[1] * s, y[1] * s, z[1] * s, o[1], x[2] * s, y[2] * s, z[2] * s, o[2]];
export const at = (m: Affine, p: V3): V3 => [m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2] + m[3]!, m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2] + m[7]!, m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2] + m[11]!];
export const turn = (m: Affine, p: V3): V3 => unit([m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2], m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2], m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2]]);
export const mul = (a: Affine, b: Affine): Affine => { const o: number[] = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[4 * r]! * b[c]! + a[4 * r + 1]! * b[4 + c]! + a[4 * r + 2]! * b[8 + c]! + (c === 3 ? a[4 * r + 3]! : 0)); return o; };
/** Frame whose z runs along d and whose x leans as far toward `up` as it can. */
export function along(d: V3, up: V3, o: V3, s = 1): Affine { const z = unit(d); let y = cross(z, up); if (Math.hypot(y[0], y[1], y[2]) < 1e-3) y = basis(z)[0]; y = unit(y); return frame(cross(y, z), y, z, o, s); }
export const spin = (a: number): Affine => [Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0];
/** v turned about unit axis k. */
export const rot = (v: V3, k: V3, a: number): V3 => { const c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };

export interface Material { /** 0 leaf, 1 bark or other mapped skin, 2 ground and stone, 3 water, 4 plain. */ kind: number; refl: V3; /** Light let through; for water: loss per metre. */ tran?: V3; rough?: number; f0?: number; /** 1 feather veins, 2 parallel, 3 fan, 4 petal. */ vein?: number; nv?: number; tex?: number; bump?: number; moss?: number; /** Blemishes of old or sick leaves, 0..1; crusts of lichen on bark, 0..1. */ spot?: number; lichen?: number }
export interface Skin { w: number; h: number; d: Uint8Array }
export interface Part { mesh?: number; vol?: number; m: Affine; tint?: V3 }
export interface Volume { n: [number, number, number]; lo: V3; hi: V3; dens: Float32Array; col: Uint8Array; leaf: number; wood: number }
export class Scene {
  tex: Skin[] = []; mat: Material[] = []; mesh: Mesh[] = []; vol: Volume[] = []; obj: Part[][] = []; private ins = new Float64Array(18 * 1024); ni = 0; private mats = new Map<string, number>();
  material(name: string, m: () => Material): number { let i = this.mats.get(name); if (i === undefined) { const v = m(); i = this.mat.length; this.mat.push(v); this.mats.set(name, i); } return i; }
  skin(s: Skin): number { this.tex.push(s); return this.tex.length - 1; }
  add(m: Mesh): number { this.mesh.push(m); return this.mesh.length - 1; }
  object(p: Part[]): number { this.obj.push(p); return this.obj.length - 1; }
  /** An object that is one mesh. */ single(m: Mesh): number { return this.object([{ mesh: this.add(m), m: UNIT }]); }
  put(obj: number, m: Affine, tint: V3 = [1, 1, 1], share: [number, number] = [0, 1]): void { const o = 18 * this.ni++; if (o + 18 > this.ins.length) { const b = new Float64Array(this.ins.length * 2); b.set(this.ins); this.ins = b; } this.ins[o] = obj; for (let i = 0; i < 12; i++) this.ins[o + 1 + i] = m[i]!; for (let i = 0; i < 3; i++) this.ins[o + 13 + i] = tint[i]!; this.ins[o + 16] = share[0]; this.ins[o + 17] = share[1]; }
  /** Lets a placed thing lean: sideways metres for each metre of its height, over what it was placed with. */ lean(i: number, x: number, y: number, was?: [number, number]): void { const o = 18 * i; this.ins[o + 3] = (was?.[0] ?? 0) + x * this.ins[o + 11]!; this.ins[o + 7] = (was?.[1] ?? 0) + y * this.ins[o + 11]!; }
  instances(f: (obj: number, m: Affine) => void): void { for (let i = 0; i < this.ni; i++) f(this.ins[18 * i]!, Array.from(this.ins.subarray(18 * i + 1, 18 * i + 13))); }
}
/** Round tube through points. `u` turns of the skin, `v` metres of it per repeat; `end` closes it. `tone` per point. */
export function tube(M: Mesh, pts: V3[], rad: number[], sides: number, mat: number, o: { reps?: number; per?: number; v0?: number; cap?: boolean; col?: V3; tone?: (i: number) => V3; bulge?: (i: number, a: number, r: number, n: V3) => number; open?: number } = {}): number {
  const n = pts.length, reps = o.reps ?? 1, per = o.per ?? 1; let x: V3 = [0, 0, 0], v = o.v0 ?? 0, prev = -1;
  for (let i = 0; i < n; i++) {
    const d = unit(sub(pts[Math.min(i + 1, n - 1)]!, pts[Math.max(i - 1, 0)]!)); if (i === 0) x = basis(d)[0]; else { x = unit(mad(x, d, -dot(x, d))); v += Math.hypot(...sub(pts[i]!, pts[i - 1]!)) / per; } const y = cross(d, x), base = M.nv, col = o.tone ? o.tone(i) : o.col ?? [1, 1, 1];
    for (let k = 0; k <= sides; k++) { const a = TAU * (k % sides) / sides, c = Math.cos(a), s = Math.sin(a), nn: V3 = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s], r = o.bulge ? o.bulge(i, a, rad[i]!, nn) : rad[i]!; M.vert(mad(pts[i]!, nn, r), nn, reps * k / sides, v, col, o.open ?? 1); }
    if (prev >= 0) for (let k = 0; k < sides; k++) { M.tri(prev + k, prev + k + 1, base + k + 1, mat); M.tri(prev + k, base + k + 1, base + k, mat); } prev = base;
  }
  if (o.bulge && n > 2) { // a swollen or folded tube: normals from its own surface, not from a round one
    const w = sides + 1, b0 = M.nv - n * w; for (let i = 0; i < n; i++) for (let k = 0; k <= sides; k++) { const j = k % sides, P = (a: number, b: number) => M.at(b0 + Math.min(n - 1, Math.max(0, a)) * w + (b + sides) % sides), q = b0 + i * w + k, m = cross(sub(P(i, j + 1), P(i, j - 1)), sub(P(i + 1, j), P(i - 1, j))), l = Math.hypot(m[0], m[1], m[2]); if (l > 1e-12) { const f = m[0] * M.q.a[3 * q]! + m[1] * M.q.a[3 * q + 1]! + m[2] * M.q.a[3 * q + 2]! < 0 ? -l : l; M.q.a[3 * q] = m[0] / f; M.q.a[3 * q + 1] = m[1] / f; M.q.a[3 * q + 2] = m[2] / f; } } }
  if (o.cap) { const d = unit(sub(pts[n - 1]!, pts[n - 2]!)), c = M.vert(mad(pts[n - 1]!, d, rad[n - 1]! * 0.5), d, 0.5, v, o.tone ? o.tone(n - 1) : o.col, o.open ?? 1); for (let k = 0; k < sides; k++) M.tri(prev + k, prev + k + 1, c, mat); } return v;
}
/** Normals again from the triangles, weighted by area; vertices at one place share theirs. */
export function resmooth(M: Mesh): void { const key = new Map<string, number>(), id = new Int32Array(M.nv); let n = 0; for (let i = 0; i < M.nv; i++) { const k = `${Math.round(M.p.a[3 * i]! * 2e4)},${Math.round(M.p.a[3 * i + 1]! * 2e4)},${Math.round(M.p.a[3 * i + 2]! * 2e4)}`; let j = key.get(k); if (j === undefined) { j = n++; key.set(k, j); } id[i] = j; }
  const N = new Float64Array(3 * n); for (let i = 0; i < M.nt; i++) { const [a, b, c] = [M.f.a[3 * i]!, M.f.a[3 * i + 1]!, M.f.a[3 * i + 2]!], k = cross(sub(M.at(b), M.at(a)), sub(M.at(c), M.at(a))); for (const q of [a, b, c]) for (let z = 0; z < 3; z++) N[3 * id[q]! + z]! += k[z]!; }
  for (let i = 0; i < M.nv; i++) { const j = 3 * id[i]!, u = unit([N[j]!, N[j + 1]!, N[j + 2]!]); M.q.a.set(u, 3 * i); } }
