// Stones as shapes. One lattice gives every stone of a body by size octave; near the camera they are drawn as solids,
// farther off as bumps on the pages (makers/land/planet-surfaces/height.ts), beyond that only as colour and slope variance.
import { type V3, Rand, basis, cross, dot, hash4, len, mad, noise, sat, scale, smooth, sub, unit } from '../../planet-surfaces/core.ts';

export interface Stone { p: V3; r: number; h: number; id: number }
/** Most ground a kind of world has under stones, in its stoniest places. The page channel `stone` says which part of it holds at a place. */
export const COVER: Record<string, number> = { earth: 0.22, mars: 0.3, moon: 0.12, ice: 0.1, lava: 0.5, ocean: 0, rock: 0.25 };
/** Share of ground under stones of widths D/2 to D where k of it lies under stones in all: k exp(-(1.79 + 0.152 / k) D), D in m
 *  (Golombek and Rapp 1997; the same family of curves holds from orbit and on the ground, Golombek et al. 2021, SEARCH). */
export const octave = (k: number, D: number) => { if (k < 1e-4) return 0; const q = 1.79 + 0.152 / k; return k * (Math.exp(-q * D / 2) - Math.exp(-q * D)); };
/** Is this stone there, where the ground holds the part `f` of its kind's most? Rocky places have more stones and larger ones. */
export const stands = (kind: string, s: Stone, f: number): boolean => { const k = COVER[kind]!, D = 2 ** Math.ceil(Math.log2(2 * s.r) - 1e-9); return ((s.id >>> 9) & 4095) / 4096 < octave(k * Math.min(f, 1), D) / octave(k, D); };
export interface Look { kind: number; tall: number; wide: number; deep: number; edge: number }
const L0: Look = { kind: 0, tall: 0, wide: 0, deep: 0, edge: 0 };
/** What a stone is: 0 slab off a bed, 1 block, 2 worn round, 3 keeled by the wind. Height and width over length; share of the height below ground. OURS. */
export function lookOf(id: number, world = ''): Look { const u = (id & 255) / 255, v = ((id >>> 5) & 255) / 255, w = ((id >>> 21) & 255) / 255, o = L0, a = ((id >>> 13) & 255) / 255; o.kind = world === 'lava' ? (u < 0.25 ? 0 : 1) : u < 0.34 ? 0 : u < 0.72 ? 1 : u < 0.86 ? 2 : 3; o.tall = [0.18, 0.36, 0.5, 0.38][o.kind]! + [0.18, 0.42, 0.25, 0.25][o.kind]! * v * v; o.wide = 0.5 + 0.45 * w; o.deep = 0.08 + 0.62 * a * a + 0.12 * v; o.edge = [34, 30, 8, 26][o.kind]!; return o; }
/** Calls back for the stones of one octave (widths D/2 to D) whose cells touch a ball at c, on a sphere of radius R.
 *  Larger stones often lie among pieces broken off them. */
export function lattice(kind: string, R: number, seed: number, D: number, c: V3, reach: number, put: (s: Stone) => void): void {
  const k = COVER[kind]!, S = 3 * D, cover = octave(k, D) + (kind === 'rock' ? 0.012 : 0), n = unit(c), rad = reach, mean = cover / (Math.PI / 4 * (0.72 * D) ** 2) * S * S;
  for (let z = Math.floor((c[2] - reach) / S); z <= (c[2] + reach) / S; z++) for (let y = Math.floor((c[1] - reach) / S); y <= (c[1] + reach) / S; y++) {
    // the shell is thin: go straight to the cells of this row that hold it
    const Y = (y + 0.5) * S, Z = (z + 0.5) * S; let x0 = Math.floor((c[0] - reach) / S), x1 = Math.floor((c[0] + reach) / S); if (Math.abs(n[0]) > 0.3) { const m = (R - Y * n[1] - Z * n[2]) / n[0], w = (S * 1.4 + rad * rad / R) / Math.abs(n[0]); x0 = Math.max(x0, Math.floor((m - w) / S)); x1 = Math.min(x1, Math.floor((m + w) / S)); }
    for (let x = x0; x <= x1; x++) {
      if (Math.abs((x + 0.5) * S * n[0] + Y * n[1] + Z * n[2] - R) > S * 1.4 + rad * rad / R) continue;
      const r = new Rand(hash4(x, y, z, seed + 700 + Math.round(D * 64)));
      for (let i = r.poisson(mean); i > 0; i--) {
        const p: V3 = [(x + r.u()) * S, (y + r.u()) * S, (z + r.u()) * S], l = len(p), d = D * (0.5 + 0.5 * r.u()); r.u(); if (Math.abs(l - R) >= S / 2) continue; const id = hash4(r.s, 1, 2, 3), o = lookOf(id, kind), q = scale(p, R / l); put({ p: q, r: d / 2, h: d * o.tall * (1 - o.deep), id });
        if (D >= 0.25 && (id >>> 27) < 13) { const f = new Rand(id), [a, b] = basis(unit(q)); for (let m = 2 + Math.floor(7 * f.u()); m > 0; m--) { const t = 6.2832 * f.u(), g = d * (0.62 + 1.7 * f.u() ** 1.6), e = d * (0.06 + 0.26 * f.u() ** 2), v = mad(mad(q, a, g * Math.cos(t)), b, g * Math.sin(t)), i2 = hash4(f.s, 4, 5, 6), o2 = lookOf(i2, kind); put({ p: scale(v, R / len(v)), r: e / 2, h: e * o2.tall * (1 - o2.deep), id: (i2 & ~0x1ffe00) | (id & 0x1ffe00) }); } }      // pieces stand or fall with their parent
      }
    }
  }
}

interface Solid { x: number; y: number; r: number; c: V3; id: number; ax: V3[]; pl: Float64Array; n: number; top: number; K: number; bed: number }
export const NEAR = 7;                               // pixels across at which a stone starts to be a solid; whole at 10
export class Rocks {
  foot: V3; e1: V3; e2: V3; up: V3; R: number; layers: { D: number; cell: number; grid: Map<number, Solid[]>; far: number }[] = []; count = 0;
  ground: (p: V3, texel: number) => number; hit: { t: number; n: V3; s: Solid | null } = { t: 0, n: [0, 0, 1], s: null };
  constructor(kind: string, R: number, seed: number, eye: V3, alpha: number, ground: (p: V3, texel: number) => number, density: (p: V3) => number, Dmin = 0.03) {
    this.up = unit(eye); this.foot = scale(this.up, R); [this.e1, this.e2] = basis(this.up); this.R = R; this.ground = ground;
    for (let D = 4; D > Dmin; D /= 2) {
      const far = Math.min(D / (NEAR * alpha), 400), high = len(eye) - R - ground(this.foot, 0.5); if (high > far) continue;
      const cell = 2 * D, grid = new Map<number, Solid[]>(); this.layers.push({ D, cell, grid, far });
      lattice(kind, R, seed, D, this.foot, far, s => {
        const q = sub(s.p, this.foot), x = dot(q, this.e1), y = dot(q, this.e2), dist = Math.hypot(x, y, high); if (dist > far || !stands(kind, s, density(s.p))) return;
        const size = smooth(NEAR, NEAR + 3, 2 * s.r / (alpha * dist)); if (size < 0.05) return;
        const r = new Rand(s.id), L = lookOf(s.id, kind), kindOf = L.kind, deep = L.deep, K = L.edge * (0.8 + 0.5 * r.u()), pn: number[] = [], add = (x: number, y: number, z: number, d: number) => { const l = Math.hypot(x, y, z); pn.push(x / l, y / l, z / l, d); }, j = (a: number) => a * (r.u() - 0.5), turn = r.u() * 6.28;
        // faces by kind: slabs split along beds, blocks broken along joints and once or twice across, keels cut by sand on two or three sides
        if (kindOf === 0) { add(j(0.16), j(0.16), 1, 0.8 + j(0.2)); add(j(0.2), j(0.2), -1, 0.85); const m = 4 + Math.floor(3 * r.u()); for (let i = 0; i < m; i++) { const g = (i + 0.7 * r.u()) / m * 6.2832; add(Math.cos(g), Math.sin(g), j(0.5), 0.68 + 0.3 * r.u()); } }
        else if (kindOf === 1) { for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) add(x + j(0.75), y + j(0.75), z + j(0.6), 0.6 + 0.26 * r.u()); for (let i = 2 + Math.floor(3 * r.u()); i > 0; i--) { const v = r.dir(); add(v[0], v[1], Math.abs(v[2]), 0.68 + 0.2 * r.u()); } }
        else if (kindOf === 2) for (let i = 0; i < 12; i++) { const z = 1 - (2 * i + 1) / 12, w = Math.sqrt(1 - z * z), g = i * 2.39996 + r.u(); add(w * Math.cos(g), w * Math.sin(g), z + j(0.3), 0.7 + 0.2 * r.u()); }
        else { const m = 3 + Math.floor(2 * r.u()); for (let i = 0; i < m; i++) { const g = (i + 0.6 * r.u()) / m * 6.2832; add(Math.cos(g), Math.sin(g), 0.55 + 0.7 * r.u(), 0.5 + 0.16 * r.u()); add(Math.cos(g + 0.6), Math.sin(g + 0.6), -0.5, 0.85); } }
        const n = pn.length / 4, pl = Float64Array.from(pn), u0 = unit(s.p), [q1, q2] = basis(u0), lean = kindOf === 0 ? 0.55 : 0.4, u = unit(mad(mad(u0, q1, j(lean)), q2, j(lean))), [t1, t2] = basis(u), long = mad(scale(t1, Math.cos(turn)), t2, Math.sin(turn)), wide = cross(u, long);
        const g = ground(s.p, Math.max(s.r * 0.4, 0.004)), tall = L.tall, H = 2 * s.r * tall * size, o: Solid = { x, y, r: s.r * 1.18 * size, c: scale(u0, R + g + H * (0.5 - deep)), id: s.id, ax: [long, scale(wide, 1 / L.wide), scale(u, 1 / tall)], pl, n, top: g + s.h, K, bed: kindOf === 0 ? 1 : 0 };
        this.count++; const m = o.r; for (let j = Math.floor((y - m) / cell); j <= (y + m) / cell; j++) for (let i = Math.floor((x - m) / cell); i <= (x + m) / cell; i++) { const key = (j + 50000) * 100000 + i + 50000; let L = grid.get(key); if (!L) grid.set(key, L = []); L.push(o); }
      });
    }
  }
  /** Signed distance to a stone, about: facets joined softly, then worn and pitted. */
  sdf(s: Solid, p: V3, fine: number): number {
    const q = sub(p, s.c), k = 1 / s.r, X = dot(q, s.ax[0]!) * k, Y = dot(q, s.ax[1]!) * k, Z = dot(q, s.ax[2]!) * k, l = Math.sqrt(X * X + Y * Y + Z * Z); if (l > 1.6) return (l - 1.25) * s.r * 0.6;
    const K = s.K; let e = 0; for (let i = 0; i < s.n; i++) e += Math.exp(K * (X * s.pl[i * 4]! + Y * s.pl[i * 4 + 1]! + Z * s.pl[i * 4 + 2]! - s.pl[i * 4 + 3]!)); let v = Math.log(e) / K; v = Math.max(v, l - 1.05);
    // worn a little, and grained; slabs show the edges of their beds
    const f = fine * k; if (v < 0.25) { v += 0.026 * noise(X * 2.1, Y * 2.1, Z * 2.1, s.id); if (f < 0.12) v += 0.014 * noise(X * 5.5, Y * 5.5, Z * 5.5, s.id + 1); if (f < 0.05) v += 0.006 * noise(X * 15, Y * 15, Z * 15, s.id + 2); if (f < 0.02) v += 0.0032 * noise(X * 40, Y * 40, Z * 40, s.id + 3); if (s.bed && f < 0.04) { const t = Z * 5.5 + 0.35 * noise(X * 1.5, Y * 1.5, Z * 3, s.id + 4), q = t - Math.floor(t); v += 0.022 * smooth(0.8, 0.95, q) * smooth(1, 0.95, q); } }
    return v * s.r * 0.62;
  }
  /** First stone along the ray before tmax. soft > 0: returns instead the share of a light of that angular radius left. */
  cast(o: V3, d: V3, tmin: number, tmax: number, alpha: number, soft = 0): number {
    const q = sub(o, this.foot), ox = dot(q, this.e1), oy = dot(q, this.e2), dx = dot(d, this.e1), dy = dot(d, this.e2), h = Math.hypot(dx, dy) + 1e-9, up = dot(d, this.up); let best = tmax, light = 1; this.hit.s = null;
    for (const L of this.layers) {
      const end = Math.min(best, soft ? Math.min(3 * L.D / Math.max(up, 0.02), 60 * L.D) : L.far * 1.05), c = L.cell; let t = tmin, i = Math.floor((ox + dx * t) / c), j = Math.floor((oy + dy * t) / c); const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1;
      for (let g = 0; g < 600 && t < end; g++) {
        const list = L.grid.get((j + 50000) * 100000 + i + 50000);
        if (list) for (const s of list) {
          const m = sub(s.c, o), b = dot(m, d), rr = s.r * 1.3, k = dot(m, m) - b * b; if (k > rr * rr || b < -rr) continue; const w = Math.sqrt(rr * rr - k); let u = Math.max(b - w, tmin), e = Math.min(b + w, best); let near = 1;
          for (let z = 0; z < 48 && u < e; z++) { const f = this.sdf(s, mad(o, d, u), alpha * u); if (soft) near = Math.min(near, f / 0.62 / (u * soft * 2 + 1e-9) + 0.5); if (f < Math.max(alpha * u * 0.15, 2e-4)) { if (soft) near = 0; else { best = u; this.hit.s = s; } break; } u += f; }
          if (soft) { light = Math.min(light, sat(near)); if (light <= 0) return 0; }
        }
        const tx = ((i + (si > 0 ? 1 : 0)) * c - ox) / dx, ty = ((j + (sj > 0 ? 1 : 0)) * c - oy) / dy; if (tx < ty) { t = tx; i += si; } else { t = ty; j += sj; } if (!(t < 1e9)) break;
      }
    }
    void h; if (soft) return light; if (!this.hit.s) return -1;
    const s = this.hit.s, p = mad(o, d, best), e = Math.max(alpha * best * 0.7, 3e-4), f = (v: V3) => this.sdf(s, mad(p, v, e), alpha * best) - this.sdf(s, mad(p, v, -e), alpha * best); this.hit.n = unit([f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]); this.hit.t = best; return best;
  }
  /** Sky light left on level ground beside stones. */
  shade(p: V3): number {
    const q = sub(p, this.foot), x = dot(q, this.e1), y = dot(q, this.e2); let a = 1; for (const L of this.layers) { const list = L.grid.get((Math.floor(y / L.cell) + 50000) * 100000 + Math.floor(x / L.cell) + 50000); if (list) for (const s of list) { const d = Math.max(0, Math.hypot(x - s.x, y - s.y) - s.r * 0.75); a *= 1 - 0.55 * Math.exp(-d / (0.35 * s.r)); } } return a;
  }
}
