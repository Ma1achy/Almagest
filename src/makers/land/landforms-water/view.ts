// source: cloud/landforms-water view.ts
import { SPECTRA, VISIBLE, eye, sample } from '../planet-surfaces/materials.ts';
import { edgePoint as home, past } from '../terrain/edge.ts';
import { type Rock, face as F0, faceMost, faceOut, faceTone, solidGap } from '../terrain/face.ts';
import { type Floor, floorAt, top as T0 } from '../terrain/floor.ts';
import { type Wood, leafTint, stand, canopy, tree as TR, treeGap } from '../terrain/forest.ts';
import { COVERS, DRY, type Cover, type Region, clamp, hash2D, mix, noise2D, plane, smooth } from './region.ts';

export interface View {
  name: string; eye: [number, number, number]; at: [number, number, number]; fov: number;
  sun: [number, number]; // azimuth from north toward east, elevation; degrees
  width?: number; height?: number; spp?: number; exposure?: number; air?: string; time?: number; wind?: number;
  wb?: number;
  brink?: boolean;
  on?: Cover;
}
export interface Scene { build: () => Region; look: (r: Region) => Look; views: View[] }
export type RGB = [number, number, number];
const EYE = eye(() => 1), NV = VISIBLE.length;
const toRgb = (f: (um: number) => number): RGB => [0, 1, 2].map(j => { let s = 0; for (let i = 0; i < NV; i++) s += EYE[j * NV + i]! * f(VISIBLE[i]!); return Math.max(s, 0.001); }) as RGB;
export const albedo = (m: keyof typeof SPECTRA, k = 1): RGB => toRgb(u => sample(SPECTRA[m], u) * k);
export interface Mat { a: RGB; b: RGB; l: number; rough: number; stone?: number; tree?: [number, number]; gloss?: number;   f?: Partial<Floor> }
export interface Look { rock: Mat; cover: Record<Cover, Mat>; water: { ext: RGB; scat: RGB; siltExt: number; silt: RGB; ior: number; waves: number; swell?: number }; stones: number;   face: Rock; iceFace: Rock; floor: Floor;   barren?: boolean; wood: Wood; shrub: RGB; pebble: RGB }
const LIES: Partial<Record<Cover, Partial<Floor>>> = { soil: { stone: 0.25, cover: 0.14, tuft: 0.12, shrubs: 0.05, rough: 0.05 }, mud: { stone: 0, cover: 0, tuft: 0, shrubs: 0, rough: 0.015 }, silt: { stone: 0.03, cover: 0.05, rough: 0.02 }, sand: { stone: 0.12, cover: 0.05, tuft: 0.02, rough: 0.03 }, gravel: { stone: 0.3, cover: 0.62, sharp: 0.05, rough: 0.05 }, debris: { stone: 2.0, cover: 0.62, sharp: 0.9, rough: 0.07 }, travertine: { stone: 0, cover: 0, tuft: 0, shrubs: 0, rough: 0.04 }, grass: { stone: 0.1, cover: 0.02, tuft: 0.9, shrubs: 0.012, rough: 0.05 }, reed: { tuft: 1, rough: 0.06 }, forest: { stone: 0.6, cover: 0.05, tuft: 0.45, shrubs: 0.2, rough: 0.06 }, ice: { stone: 0.2, cover: 0.015, tuft: 0, shrubs: 0, rough: 0.05 }, snow: { stone: 0, cover: 0, tuft: 0, shrubs: 0, rough: 0.02 }, dark: { stone: 0.3, cover: 0.3, sharp: 0.7, rough: 0.05 } };
const M = (a: RGB, b: RGB, l: number, rough: number, x: Partial<Mat> = {}): Mat => ({ a, b, l, rough, ...x });
export function earthLook(over: { rock?: Mat; cover?: Partial<Record<Cover, Mat>>; water?: Partial<Look['water']>; stones?: number; face?: Partial<Rock>; iceFace?: Partial<Rock>; floor?: Partial<Floor>; barren?: boolean; wood?: Partial<Wood>; shrub?: RGB; pebble?: RGB } = {}): Look {
  const c: Record<Cover, Mat> = {
    soil: M(albedo('soil'), albedo('soil', 0.7), 9, 0.03), mud: M(albedo('soil', 0.55), albedo('shale', 0.8), 14, 0.008, { gloss: 0.35 }), silt: M(albedo('sand', 0.62), albedo('soil', 1.3), 22, 0.008),
    sand: M(albedo('sand', 0.95), albedo('sand', 0.75), 18, 0.012), gravel: M(albedo('granite', 0.78), albedo('shale', 1.15), 11, 0.03, { stone: 0.14 }), debris: M(albedo('granite', 0.62), albedo('shale', 0.95), 16, 0.07, { stone: 0.9 }),
    travertine: M([0.66, 0.61, 0.51], [0.50, 0.375, 0.235], 6, 0.03), grass: M(albedo('grass'), albedo('dryGrass', 0.75), 35, 0.03), reed: M(albedo('dryGrass', 0.7), albedo('grass', 0.8), 12, 0.09),
    forest: M(albedo('forest', 1.15), albedo('grass', 0.62), 60, 0.05, { tree: [7.5, 13] }), ice: M(albedo('oldIce', 0.56), albedo('blueIce', 0.62), 45, 0.02, { gloss: 0.1 }), snow: M(albedo('snow', 0.89), albedo('snow', 0.83), 40, 0.012),
    frost: M(albedo('co2Ice'), albedo('snow', 0.8), 20, 0.01), dark: M(albedo('basalt', 0.8), albedo('basalt'), 20, 0.01), foam: M(albedo('foam'), albedo('foam', 0.9), 5, 0.02), ...over.cover };
  return { rock: over.rock ?? M(albedo('granite', 0.8), albedo('shale'), 40, 0.10), cover: c, face: { bed: 7, joint: 9, massive: 0.5, relief: 0.32, stain: 0.35, strike: 0.7, seed: 401, ...over.face }, iceFace: { bed: 13, joint: 8, massive: 0.95, relief: 0.26, stain: 0, strike: 1.1, seed: 402, ...over.iceFace },
    ...(over.barren ? { barren: true } : {}), floor: { stone: 0.9, cover: 0.3, sharp: 0.8, wash: 60, shrub: 0.6, shrubs: 0.1, tuft: 0.12, rough: 0.06, seed: 403, ...over.floor }, wood: { H: 14, spire: 0.55, seed: 404, ...over.wood }, shrub: over.shrub ?? [0.115, 0.118, 0.070], pebble: over.pebble ?? albedo('shale', 1.1), stones: over.stones ?? 1,
    water: { ext: [0.42, 0.075, 0.045], scat: [0.0009, 0.0042, 0.0056], siltExt: 9, silt: [0.150, 0.118, 0.070], ior: 1.333, waves: 1, ...over.water } };
}

const LEAF = [1, 1, 1], DIRT: RGB = [0.17, 0.15, 0.125], BLUE: RGB = [0.40, 0.66, 0.82];
export interface Prep { hi: Float32Array[]; av: Float32Array[]; open: Float32Array; ox: Float32Array; oy: Float32Array; bound: Float32Array }
export function prepare(r: Region, look: Look): Prep {
  const { n, dx } = r, bound = plane(n), h = plane(n), names = COVERS.filter(c => r.cover[c]);
  for (let i = 0; i < n * n; i++) { h[i] = r.rock[i]! + r.soil[i]! + r.ice[i]!; let b = 0.35 * dx * 0.25; for (const c of names) { const w = r.cover[c]![i]!; if (w <= 0.01) continue; const m = look.cover[c]; b = Math.max(b, m.tree ? m.tree[1] * 1.25 : 0, (m.f?.stone ?? LIES[c]?.stone ?? 0) * 0.5); } bound[i] = b; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, sx = h[y * n + Math.min(n - 1, x + 1)]! - h[y * n + Math.max(0, x - 1)]!, sy = h[Math.min(n - 1, y + 1) * n + x]! - h[Math.max(0, y - 1) * n + x]!, s = Math.hypot(sx, sy) / 2 / dx; bound[i] = bound[i]! + look.rock.rough * Math.min(dx * 3, 60) * (s > 0.1 ? 1 : 0.4) + (s > 0.18 ? Math.min(4, s) * faceMost((r.cover.ice?.[i] ?? 0) > 0.4 ? look.iceFace : look.face) * smooth(0.3, 0.9, s + 0.3) + 1.2 : 1.3); }
  const m0 = plane(n), m1 = new Float32Array(n * n); for (let i = 0; i < n * n; i++) m1[i] = Math.max(h[i]! + bound[i]!, r.water[i]! + 0.3);
  const m2 = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = y * n; let b = m1[o + x]!; for (let p = Math.max(0, x - 2); p <= Math.min(n - 1, x + 2); p++) { const q = m1[o + p]!; if (q > b) b = q; } m2[o + x] = b; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let b = -1e9; for (let p = Math.max(0, y - 2); p <= Math.min(n - 1, y + 2); p++) { const q = m2[p * n + x]!; if (q > b) b = q; } m0[y * n + x] = b; }
  if (r.vol) { const v = r.vol, z = v.z0 + v.nz * v.s; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = (x + 0.5) * dx, Y = (y + 0.5) * dx; if (X > v.x0 - dx && Y > v.y0 - dx && X < v.x0 + v.nx * v.s + dx && Y < v.y0 + v.ny * v.s + dx) m0[y * n + x] = Math.max(m0[y * n + x]!, z); } }
  const hi = [m0], av = [h]; for (let m = n >> 1; m >= 1; m >>= 1) { const a = hi[hi.length - 1]!, c = av[av.length - 1]!, p = plane(m), q = plane(m); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const o = 2 * y * 2 * m + 2 * x, e = o + 2 * m; p[y * m + x] = Math.max(a[o]!, a[o + 1]!, a[e]!, a[e + 1]!); q[y * m + x] = (c[o]! + c[o + 1]! + c[e]! + c[e + 1]!) / 4; } hi.push(p); av.push(q); }
  const N = n >> 1, open = plane(N), ox = plane(N), oy = plane(N);
  return { hi, av, open, ox, oy, bound };
}
export class Drawer {
  r: Region; p: Prep; k: Look; size: number; levels: number; names: Cover[]; mats: Mat[]; cv: Float32Array[]; w = new Float64Array(16); iceAt = -1;
  constructor(r: Region, p: Prep, k: Look) {
    this.r = r; this.p = p; this.k = k; this.size = r.n * r.dx; this.levels = p.hi.length - 1; this.names = COVERS.filter(c => r.cover[c] && c !== 'foam');
    this.mats = this.names.map(c => k.cover[c]); this.cv = this.names.map(c => r.cover[c]!); this.iceAt = this.names.indexOf('ice'); this.F = { ...k.floor }; }
  hx = 0; hy = 0;
  go(x: number, y: number): void { if (this.r.outside === 'edge') { past({ size: this.size, low: this.r.band?.low, high: this.r.band?.high, seed: this.r.seed }, x, y); this.hx = clamp(home.x, 0, this.size * 0.999999); this.hy = clamp(home.y, 0, this.size * 0.999999); } else { this.hx = this.fold(x); this.hy = this.fold(y); } }
  wet(x: number, y: number): number { this.go(x, y); return this.waterAt(this.hx, this.hy); }
  fold(x: number): number { const S = this.size; let q = x / (2 * S); q -= Math.floor(q); q *= 2 * S; return q < S ? q : 2 * S - q; }
  bil(a: Float32Array, x: number, y: number, n = this.r.n, dx = this.r.dx): number { x = clamp(x / dx - 0.5, 0, n - 1.001); y = clamp(y / dx - 0.5, 0, n - 1.001); const i = x | 0, j = y | 0, p = x - i, q = y - j, o = j * n + i; return (a[o]! * (1 - p) + a[o + 1]! * p) * (1 - q) + (a[o + n]! * (1 - p) + a[o + n + 1]! * p) * q; }
  base(x: number, y: number, fp: number): number {
    const { n, dx } = this.r, av = this.p.av; if (fp > 2 * dx) { const L = Math.min(Math.floor(Math.log2(fp / dx)), this.levels - 3); return this.bil(av[L]!, x, y, n >> L, dx * 2 ** L); }
    const a = av[0]!, X = clamp(x / dx - 0.5, 1, n - 2.001), Y = clamp(y / dx - 0.5, 1, n - 2.001), i = X | 0, j = Y | 0, p = X - i, q = Y - j, p1 = 1 - p, q1 = 1 - q, w0 = p1 * p1 * p1 / 6, w1 = (3 * p * p * p - 6 * p * p + 4) / 6, w3 = p * p * p / 6, w2 = 1 - w0 - w1 - w3, o = (j - 1) * n + i - 1;
    const R = (k: number) => a[k]! * w0 + a[k + 1]! * w1 + a[k + 2]! * w2 + a[k + 3]! * w3, v0 = q1 * q1 * q1 / 6, v1 = (3 * q * q * q - 6 * q * q + 4) / 6, v3 = q * q * q / 6;
    return R(o) * v0 + R(o + n) * v1 + R(o + 2 * n) * (1 - v0 - v1 - v3) + R(o + 3 * n) * v3;
  }
  occ = 1; leaf = 0; wood = 0; tone = 0; stone = 0; tree = 0; steep = 0;
  ground(x: number, y: number, fp: number, ray = -1e9): number {
    this.go(x, y); const X = this.hx, Y = this.hy, { dx } = this.r, b = this.base(X, Y, fp); if (ray > b) { const n = this.r.n, e = b + this.p.bound[Math.min(n - 1, Y / dx | 0) * n + Math.min(n - 1, X / dx | 0)]!; if (ray > e) { this.wood = 0; this.steep = 0; return e; } }
    this.occ = 1; this.tone = 0; this.stone = 0; this.tree = 0; this.lies = 0;
    const e = Math.max(dx, fp), ec = Math.max(fp, dx), h_ = 0.6 * e, sl = Math.hypot(this.base(X + h_, Y, ec) - this.base(X - h_, Y, ec), this.base(X, Y + h_, ec) - this.base(X, Y - h_, ec)) / (2 * h_), w = this.w, F = this.F, K = this.k; this.steep = sl;
    const edge = fp < 12 ? 0.26 * smooth(12, 6, fp) * noise2D(x / 23, y / 23, 5) + (fp < 2.6 ? 0.2 * smooth(2.6, 1.3, fp) * noise2D(x / 5.3, y / 5.3, 6) : 0) + (fp < 0.45 ? 0.16 * smooth(0.45, 0.22, fp) * noise2D(x / 0.9, y / 0.9, 7) : 0) + (fp < 0.09 ? 0.14 * smooth(0.09, 0.045, fp) * noise2D(x / 0.17, y / 0.17, 8) : 0) : 0; let rest = 1, tr = 0, h = 0; F.stone = F.cover = F.sharp = F.shrubs = F.tuft = F.rough = 0;
    const lay = (f: Partial<Floor>, u: number) => { const g = K.floor; F.stone += u * (f.stone ?? g.stone); F.cover += u * (f.cover ?? g.cover); F.sharp += u * (f.sharp ?? g.sharp); F.shrubs += u * (f.shrubs ?? g.shrubs); F.tuft += u * (f.tuft ?? g.tuft); F.rough += u * (f.rough ?? g.rough); };
    for (let i = this.cv.length - 1; i >= 0; i--) { const c = this.bil(this.cv[i]!, X, Y), m = this.mats[i]!, name = this.names[i]!; if (m.tree) { tr = c > 0.004 ? stand(c, x, y, sl, K.wood.seed + 50, fp) : 0; const u = Math.min(1, tr * 1.15) * rest; w[i] = u; rest -= u; lay({ ...LIES[name], ...m.f }, u); continue; } const green = name === 'grass' || name === 'reed', soft = fp > 40 ? 0.5 : 0.3, q = c <= 0.01 ? 0 : c >= 0.99 ? 1 : green ? clamp(c * (1 + 0.22 * edge), 0, 1) : smooth(0.5 - soft, 0.5 + soft, c + 0.45 * edge), u = q * rest; w[i] = u; rest -= u; lay({ ...LIES[name], ...m.f }, u); }
    w[15] = rest; lay({}, rest); if (K.barren) F.tuft = F.shrubs = tr = 0;
    for (let l = Math.min(dx * 3, 60), k = 0; l > fp * 1.6 && l > 2; l *= 0.47, k++) { const q = smooth(1.6, 3.5, l / fp), z = noise2D(x / l + k * 3.7, y / l + k * 7.9, 40 + k); h += q * (0.5 * F.rough + 0.55 * rest * this.k.rock.rough * smooth(0.05, 0.7, sl + 0.12)) * l * 0.32 * (sl > 0.5 && rest > 0.4 ? 0.5 - Math.abs(z) * 0.75 : z) * (rest > 0.4 && sl > 0.6 && l < 12 ? 0.35 : 1); }
    const flat = smooth(1.0, 0.55, sl); if (flat > 0 && fp < 1.6 || !(ray > -1e8)) { floorAt(F, x, y, sl, 0, fp); h += T0.h * flat; this.lies = flat; this.occ = 1 - flat * (1 - T0.occ); }
    let st = 0; this.crack = 0; const ii = this.iceAt; if (ii >= 0 && this.bil(this.cv[ii]!, X, Y) > 0.4) { if (fp < 5) { const c = this.cracks(x, y, fp); if (c > 0) { h -= c; this.crack = c; this.occ *= Math.exp(-c / 9); } } if (fp < 8) h += 0.7 * this.streak(x, y, 60, 5, 640) * w[ii]! * smooth(8, 3, fp);
      if (fp < 0.6) {
        const k = w[ii]! * smooth(0.6, 0.25, fp), a = noise2D(x / 3.1, y / 3.1, 645), b = noise2D(x / 0.9, y / 0.9, 646), rn = this.streak(x, y, 34, 2.6, 647), run = smooth(0.16, 0.02, Math.abs(rn)); h += k * (0.42 * (0.7 - Math.abs(a) * 1.5) + 0.13 * (0.6 - Math.abs(b) * 1.3) - 0.55 * run); this.crack = Math.max(this.crack, k * run * 3.2); st = Math.max(st, 0.10 * k * smooth(0.1, 1.0, noise2D(x / 13, y / 13, 648))); } }
    void st; this.wood = tr; if (tr > 0.004) { canopy(K.wood, x, y, tr, fp); if (TR.kind) { h = Math.max(h, TR.h); this.tree = TR.kind; this.tone = TR.tone; this.lies = 0; this.occ = 0.92; } else this.occ *= TR.floor; }
    return b + h;
  }
  private at(x: number, y: number): [number, number, number] { this.go(x, y); return this.way(this.hx, this.hy); }
  private way(x: number, y: number): [number, number, number] { const a = this.bil(this.r.vx, x, y), b = this.bil(this.r.vy, x, y), l = Math.hypot(a, b); return l > 0.05 ? [a / l, b / l, this.bil(this.r.silt, x, y)] : [0, 0, 0]; }
  streak(x: number, y: number, along: number, across: number, s: number): number { const C = along * 1.5, u = x / C - 0.5, v = y / C - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), a = smooth(0, 1, u - i0), b = smooth(0, 1, v - j0); let sum = 0, w2 = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const cx = (i0 + i + 0.5) * C, cy = (j0 + j + 0.5) * C, [p, q] = this.at(cx, cy); const w = (i ? a : 1 - a) * (j ? b : 1 - b), h = hash2D(i0 + i, j0 + j, s) & 1023; if (!p && !q) continue; sum += w * noise2D(((x - cx) * p + (y - cy) * q) / along + h, ((y - cy) * p - (x - cx) * q) / across + h * 0.37, s); w2 += w * w; } return w2 ? sum / Math.sqrt(w2) : 0; }
  // source: measured temperate crevasses 20-30 m deep, 30-90 m spacing (m)
  private cracks(x: number, y: number, fp: number): number { let d = 0; for (let k = 0; k < 2; k++) { const C = k ? 26 : 58, W = k ? 1.5 : 3.6; if (fp > W * 1.6) continue; const i0 = Math.floor(x / C), j0 = Math.floor(y / C); for (let j = j0 - 1; j < j0 + 2; j++) for (let i = i0 - 1; i < i0 + 2; i++) { const h = hash2D(i, j, 700 + k), cx = (i + (h & 255) / 255) * C, cy = (j + ((h >>> 8) & 255) / 255) * C, [p, q, c] = this.at(cx, cy); if (c < 0.12 + 0.75 * ((h >>> 16) & 255) / 255) continue; const u = (x - cx) * p + (y - cy) * q, v = (y - cy) * p - (x - cx) * q, L = C * (0.45 + 0.5 * c), t = v / L; if (Math.abs(t) >= 1) continue; const bend = u + 0.10 * L * t * t - 0.9 * noise2D(v / 9, h & 63, 9), w = W * (0.35 + 0.9 * c) * (1 - t * t), e = Math.abs(bend) / w; if (e < 1) d = Math.max(d, (k ? 9 : 24) * Math.min(1, w / 2) * (1 - e ** 1.5)); } } return d; }
  crack = 0; lies = 0; F: Floor;
  waterAt(X: number, Y: number): number { const { n, dx, water: a } = this.r, x = clamp(X / dx - 0.5, 0, n - 1.001), y = clamp(Y / dx - 0.5, 0, n - 1.001), i = x | 0, j = y | 0, o = j * n + i, p = x - i, q = y - j, s = a[o]!, t = a[o + 1]!, u = a[o + n]!, w = a[o + n + 1]!; if (s < DRY / 2 || t < DRY / 2 || u < DRY / 2 || w < DRY / 2) return DRY; return (s * (1 - p) + t * p) * (1 - q) + (u * (1 - p) + w * p) * q; }
  solid(x: number, y: number, z: number): number { const v = this.r.vol; if (!v) return -1e9; const a = (x - v.x0) / v.s, b = (y - v.y0) / v.s, c = (z - v.z0) / v.s; if (a < 0 || b < 0 || c < 0 || a >= v.nx - 1 || b >= v.ny - 1 || c >= v.nz - 1) return -1e9; const i = a | 0, j = b | 0, k = c | 0, p = a - i, q = b - j, s = c - k, o = (k * v.ny + j) * v.nx + i, d = v.d, e = o + v.nx, f = o + v.nx * v.ny, g = f + v.nx; return ((d[o]! * (1 - p) + d[o + 1]! * p) * (1 - q) + (d[e]! * (1 - p) + d[e + 1]! * p) * q) * (1 - s) + ((d[f]! * (1 - p) + d[f + 1]! * p) * (1 - q) + (d[g]! * (1 - p) + d[g + 1]! * p) * q) * s; }
  rockAt(x: number, y: number, z: number, fp: number): number { const s = this.solid(x, y, z); if (s < -1e8) return s; let q = 0; for (let l = 9, k = 0; l > fp * 2 && k < 7; l *= 0.45, k++) q += l * 0.10 * noise2D((x + z * 0.31) / l, (y * 0.8 + z * 1.7) / l, 60 + k); return s + q * 0.6; }
  private solidOf(): Rock | null { if (this.steep < 0.62 || this.tree) return null; if (this.iceAt >= 0 && this.w[this.iceAt]! > 0.5) return this.k.iceFace; return this.w[15]! > 0.25 ? this.k.face : null; }
  over(x: number, y: number, z: number, fp: number, ray = -1e9): number { const c = z - this.ground(x, y, fp, ray), R = this.solidOf(), g = R ? solidGap(R, c, this.steep, x, y, z, fp) : c; this.trunk = false; if (this.wood > 0.004 && c > 0) { const t = treeGap(this.k.wood, x, y, c, this.wood, fp); if (t < g) { this.trunk = true; return t; } } return g; }
  trunk = false;
  bedColour(x: number, y: number, z: number, out: RGB): number { const r = this.r, b = r.beds!, P = r.bedPeriod ?? b[b.length - 1]!.top; let s = z - (r.dip ? x * r.dip[0] + y * r.dip[1] : 0) + 1.5 * noise2D(x / 90, y / 90, 71); s -= Math.floor(s / P) * P; let i = 0; while (i < b.length - 1 && b[i]!.top < s) i++; const f = 0.86 + 0.16 * noise2D(s * 0.9, 0.5 + x * 0.004, 72) + 0.08 * noise2D(s * 4, x * 0.01, 73); for (let k = 0; k < 3; k++) out[k] = b[i]!.rgb[k]! * f; return b[i]!.hard; }
  private al: RGB = [0, 0, 0]; private bd: RGB = [0, 0, 0];
  /** Colour under the liquid or in the open at a ground point already evaluated by ground(). wet 0..1 darkens. */
  paint(x: number, y: number, z: number, fp: number, wet: number, steep: number): RGB {
    const c = this.al, w = this.w; c[0] = c[1] = c[2] = 0; const tone = this.tone, spot = (l: number, s: number) => l > fp * 2 ? noise2D(x / l, y / l, s) : 0;
    this.crack = this.tree ? 0 : this.crack; if (this.tree) { const i = this.names.indexOf('forest'), m = this.mats[i >= 0 ? i : 0]!, q = clamp(0.38 + 0.5 * tone + 0.25 * spot(m.l, 21), 0, 1), f = 1.5 * (1 + 0.3 * this.leaf), v = TR.seen; leafTint(LEAF);
      for (let k = 0; k < 3; k++) c[k] = mix(m.a[k]!, m.b[k]!, q) * LEAF[k]! * (v > 0 ? f : 1); return c; }
    const add = (m: Mat, u: number, s: number) => { const q = clamp(0.42 + 0.09 * spot(m.l, s) + 0.06 * spot(m.l * 0.21, s + 1) + 0.07 * spot(m.l * 0.05, s + 5) + 0.12 * spot(m.l * 5, s + 2), 0, 1), f = 1 + 0.06 * spot(0.5, s + 3) + 0.08 * spot(0.06, s + 4) + 0.08 * spot(0.012, s + 6); for (let k = 0; k < 3; k++) c[k]! += u * mix(m.a[k]!, m.b[k]!, q) * f; };
    for (let i = 0; i < this.cv.length; i++) if (w[i]! > 0.004) { if (this.mats[i]!.tree) { add(this.k.cover.soil, w[i]! * 0.3, 190); add(this.k.cover.grass, w[i]! * 0.55, 191); } else add(this.mats[i]!, w[i]!, 200 + i * 9); }
    if (w[15]! > 0.004) { if (this.r.beds) { this.bedColour(x, y, z, this.bd); const f = 1 + 0.08 * spot(3, 31) + 0.07 * spot(0.4, 32); for (let k = 0; k < 3; k++) c[k]! += w[15]! * this.bd[k]! * f; } else add(this.k.rock, w[15]!, 190); }
    const ii = this.iceAt; if (ii >= 0 && w[ii]! > 0.05) {
      const g = fp < 30 ? 0.6 * this.streak(x, y, 260, 16, 641) + 0.4 * this.streak(x, y, 90, 5, 642) * smooth(9, 4, fp) : 0.6 * this.streak(x, y, 420, 45, 643), f = w[ii]! * 0.42 * smooth(-0.3, 1.3, g); for (let k = 0; k < 3; k++) c[k] = c[k]! * (1 - f) + f * DIRT[k]!; }
    const L = this.lies; if (L > 0.02) { const o = T0, sa = this.k.cover.sand.a, tu = this.k.cover.grass, st = L * o.stone, pl = L * o.plant, tf = L * o.tuft * (1 - o.stone), bare = L * w[15]! * 0.45 * o.sand, dk = 1 - L * 0.5 * o.crack; for (let k = 0; k < 3; k++) { let v = mix(c[k]!, sa[k]!, bare); v = mix(v, mix(tu.a[k]!, tu.b[k]!, 0.35) * 1.3 * (1 + 0.5 * o.leaf * o.plant), tf * (1 - 0.0)); v = mix(v, mix(this.k.pebble[k]!, c[k]!, 0.45) * (1 + 0.8 * o.tone), st); c[k] = mix(v, this.k.shrub[k]! * (1 + 0.7 * o.leaf), pl) * dk; } }
    const R = steep > 0.7 ? ii >= 0 && w[ii]! > 0.5 ? this.k.iceFace : w[15]! > 0.25 ? this.k.face : null : null; if (R) { const on = smooth(0.7, 1.2, steep) * (R === this.k.face ? w[15]! : w[ii]!); faceOut(R, x, y, z, Math.max(fp, 0.02)); faceTone(R, x, y, z, fp, 1 / Math.hypot(1, steep)); const ice = R === this.k.iceFace, f = 1 + on * ((ice ? 0.10 : 0.24) * F0.tone - (ice ? 0.12 : 0.42) * F0.crack - 0.55 * F0.run); for (let k = 0; k < 3; k++) c[k] = ice ? mix(c[k]!, BLUE[k]!, on * clamp(0.28 + 0.3 * F0.pale + 0.4 * F0.crack, 0, 0.8)) * f : c[k]! * f * (1 + on * 0.1 * F0.pale); }
    if (this.crack > 0.4) { const f = 1 - Math.exp(-this.crack / 5); for (let k = 0; k < 3; k++) c[k] = mix(c[k]!, BLUE[k]!, f); }
    if (wet > 0) for (let k = 0; k < 3; k++) c[k] = c[k]! * mix(1, 0.32 + 0.35 * c[k]!, wet); void steep; return c;
  }
  through(x: number, y: number, z: number, fp: number, out: RGB): number {
    this.go(x, y); const X = this.hx, Y = this.hy, W = this.k.water, vx = this.bil(this.r.vx, X, Y), vy = this.bil(this.r.vy, X, Y), V = Math.hypot(vx, vy), depth = Math.max(z - this.ground(x, y, fp), 0.01), steep = this.steep, bed = this.paint(x, y, z - depth, fp, 0.4, steep);
    const silt = this.bil(this.r.silt, X, Y) * (1 + (fp < 60 ? 0.18 * noise2D(x / 55 - 0.4 * vx, y / 55, 81) : 0));
    for (let k = 0; k < 3; k++) { const kw = W.ext[k]! + W.siltExt * silt * (k === 2 ? 1.35 : k ? 1 : 0.8), a = Math.exp(-kw * depth), body = (W.scat[k]! + W.siltExt * silt * W.silt[k]! * 0.55) / kw * 1.25; out[k] = bed[k]! * a * a + body * (1 - a * Math.exp(-kw * depth / 0.8)); }
    const fo = this.r.cover.foam, f = fo ? this.bil(fo, X, Y) : 0; if (f <= 0.02) return 0;
    const l = Math.max(V, 0.3), ax = vx / l, ay = vy / l, a = (x * ax + y * ay) / 2.6, b = (y * ax - x * ay) / 0.7, q = fp < 3 ? 0.55 * noise2D(a, b, 91) + 0.35 * noise2D(a * 2.7, b * 2.7, 92) + (fp < 0.3 ? 0.25 * noise2D(a * 9, b * 9, 93) : 0) : 0, g0 = smooth(0.55, 1.1, f * 1.35 + 0.42 * q) * 0.92, we = Math.max(this.r.dx, fp), at = this.waterAt(X, Y), wx = this.wet(x + we, y) - at, wy = this.wet(x, y + we) - at, fall = Math.max(Math.abs(wx), Math.abs(wy)) < 1e4 ? smooth(0.5, 1.6, Math.hypot(wx, wy) / we) : 0;
    const ac = x * -ay + y * ax, th = fall > 0 ? 0.5 * noise2D(ac / 5.5, z / 45, 94) + 0.4 * noise2D(ac / 1.7, z / 17, 95) * smooth(1.7, 0.6, fp) + 0.25 * noise2D(ac / 0.6, z / 7, 96) * smooth(0.6, 0.2, fp) : 0, g = mix(g0, clamp(0.80 + 0.45 * th, 0.15, 1), fall), lit = mix(1, 0.72 + 0.30 * th, fall);
    for (let k = 0; k < 3; k++) out[k] = mix(out[k]!, lit * 0.72, g);
    return g;
  }
}
