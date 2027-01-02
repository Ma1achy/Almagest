import { stampPatchCraters } from '../craters-stamp';
import { type Vector3, Rand, cell, cells, clamp, cross, dot, fbm, hash4, len, lost, mad, mix, noise, sat, scale, shown, smooth, unit } from '../../surfaces/core.ts';
import { type Crater, type Ground, basins, gather, lostCraterSlope, stamp } from './craters.ts';
import { type Node } from '../../surfaces/network.ts';
import { type Arc, type Bump, LEVELS, collectPatchCraters, evalLava, evalValley, focusPatch, makeRiverCache, putArc, ridges, warpLinks } from '../../surfaces/relief/height-parts.ts';
import { WORLD_FIELDS, FIELDS, type World, macro, prepare, relief } from './worlds.ts';

export const HEIGHT_CHANNELS = { slope: 0, a: 1, b: 2, c: 3, d: 4, e: 5 } as const;
export const CHANNELS = 6;
export interface Out { h: number; c: Float64Array }

const big = new WeakMap<World, Crater[]>();
const riverOf = makeRiverCache(macro);

function dunes(p: Vector3, wind: Vector3, l: number, texel: number, seed: number, lee = 0.62): number {
  const w = shown(l * 0.7, texel), H = l / 15;
  if (w < 1) lost.v += (1 - w * w) * 0.03;
  if (w <= 0) return 0;
  const f = 1 / (3.5 * l), bend = noise(p[0] * f, p[1] * f, p[2] * f, seed) * 0.55 + 0.22 * noise(p[0] * f * 2.3, p[1] * f * 2.3, p[2] * f * 2.3, seed + 1);
  const amp = sat(0.75 + 0.45 * noise(p[0] * f * 0.8, p[1] * f * 0.8, p[2] * f * 0.8, seed + 2));
  const x = dot(p, wind) / l + bend, t = x - Math.floor(x), L = Math.min(0.4, H * 1.0 / (lee * l));
  const z = t < 1 - L ? smooth(0, 1, t / (1 - L)) * 0.35 + 0.65 * t / (1 - L) : 1 - (t - 1 + L) / L;
  return w * H * amp * (z - 0.48);
}

export class Patch {
  w: World; texel: number; craters: Crater[] = []; links: Node[][] = []; arcs: Arc[] = []; bumps: Bump[] = [];
  constructor(w: World, centre: Vector3, rad: number, texel: number) {
    prepare(w); this.w = w; this.texel = texel;
    const c = scale(centre, w.R / len(centre));
    collectPatchCraters(w, c, rad, texel, big, basins, gather, this.craters);
    if (w.kind === 'earth' || w.kind === 'mars') {
      const r = riverOf(w), top = w.kind === 'earth' ? LEVELS : 4;
      for (let n = 0; n < top; n++) this.links.push(r.spacing(n) > 2.5 * texel ? r.near(n, c, rad * 1.1 + r.spacing(n) * 0.3) : []);
    }
    if (w.kind === 'ice') this.cracks(c, rad);
    const o = new Float64Array(FIELDS); macro(w, unit(c), o);
    this.stones(c, rad, o);
  }

  cracks(c: Vector3, rad: number): void {
    const { w, texel } = this, r = new Rand(w.seed + 300);
    for (let i = 0; i < 120; i++) putArc(scale(r.dir(), w.R), r, w.R * (0.5 + 1.3 * r.u()), 3000 + 9000 * r.u() ** 3, 150, c, rad, this.arcs);
    for (let L = 4e5, o = 0; L > 60; L /= 2.6, o++) {
      const W = L / 70, S = L * 1.6; if (W * 2 < texel) break;
      const q = rad + L * 0.8;
      for (let z = Math.floor((c[2] - q) / S); z <= (c[2] + q) / S; z++) for (let y = Math.floor((c[1] - q) / S); y <= (c[1] + q) / S; y++) for (let x = Math.floor((c[0] - q) / S); x <= (c[0] + q) / S; x++) {
        const rr = new Rand(hash4(x, y, z, w.seed + 310 + o));
        for (let k = 0; k < 7; k++) {
          const p: Vector3 = [(x + rr.u()) * S, (y + rr.u()) * S, (z + rr.u()) * S], l = len(p), s = rr.s;
          if (Math.abs(l - w.R) < S / 2) putArc(scale(p, w.R / l), rr, L, W, 0.05 * W, c, rad, this.arcs); else rr.s = s;
        }
      }
    }
    this.arcs.sort((a, b) => b.w - a.w || a.age - b.age);
  }

  stones(c: Vector3, rad: number, o: Float64Array): void {
    const { w, texel } = this; if (texel > 3 || w.kind === 'ocean') return;
    const k = { earth: 0.03, mars: 0.09, moon: 0.035, ice: 0.07, lava: 0.05, ocean: 0, rock: 0.16 }[w.kind], q = 1.79 + 0.152 / k;
    void o;
    for (let D = 4; D > Math.max(0.04, 2.5 * texel); D /= 2) {
      const cover = k * (Math.exp(-q * D / 2) - Math.exp(-q * D)) + (w.kind === 'rock' ? 0.012 : 0), S = 3 * D;
      const mean = cover / (Math.PI / 4 * (0.72 * D) ** 2) * S * S, reach = rad + D;
      const n = unit(c);
      for (let z = Math.floor((c[2] - reach) / S); z <= (c[2] + reach) / S; z++) for (let y = Math.floor((c[1] - reach) / S); y <= (c[1] + reach) / S; y++) for (let x = Math.floor((c[0] - reach) / S); x <= (c[0] + reach) / S; x++) {
        const m = [(x + 0.5) * S, (y + 0.5) * S, (z + 0.5) * S]; if (Math.abs(m[0]! * n[0] + m[1]! * n[1] + m[2]! * n[2] - w.R) > S * 1.4 + rad * rad / w.R) continue;
        const r = new Rand(hash4(x, y, z, w.seed + 700 + Math.round(D * 8)));
        for (let i = r.poisson(mean); i > 0; i--) {
          const p: Vector3 = [(x + r.u()) * S, (y + r.u()) * S, (z + r.u()) * S], l = len(p), d = D * (0.5 + 0.5 * r.u()), tall = 0.35 + 0.4 * r.u();
          if (Math.abs(l - w.R) < S / 2) this.bumps.push({ p: scale(p, w.R / l), r: d / 2, h: d * tall, id: r.s });
        }
      }
    }
  }

  all: { craters: Crater[]; links: Node[][]; arcs: Arc[]; bumps: Bump[] } | null = null;
  focus(d: Vector3, rad: number): void {
    const a = this.all ??= { craters: this.craters, links: this.links, arcs: this.arcs, bumps: this.bumps };
    const f = focusPatch(this.w, a, d, rad, k => 1.2 * k.r, riverOf, this.texel);
    this.craters = f.craters; this.links = f.links; this.arcs = f.arcs; this.bumps = f.bumps;
  }

  at(d: Vector3, m: Float64Array, out: Out): void {
    const { w, texel } = this, p = scale(d, w.R), s = w.seed, c = out.c, G = relief(w.g);
    let h = m[WORLD_FIELDS.h]!; const rel = m[WORLD_FIELDS.relief]!; lost.v = 0; c.fill(0);
    const V: Vector3 = this.links.length ? warpLinks(p, texel, s) : [0, 0, 0];
    const g: Ground = { h: 0, n1: m[WORLD_FIELDS.n1]!, fresh: 0, cover: [] };
    if (this.craters.length) stampPatchCraters(this.craters, p, texel, g, m[WORLD_FIELDS.n1]!, stamp);
    let stone = 0;
    switch (w.kind) {
      case 'earth': {
        const land = m[WORLD_FIELDS.aux]!, sand = m[WORLD_FIELDS.sand]!, amp = rel, plain = 0.06;
        if (land > 0.02) {
          const near = smooth(-40, 250, h);
          h += near * evalValley(p, V, this.links, riverOf(w), G, Math.max(amp, plain * 0.4), LEVELS, m[WORLD_FIELDS.rain]! > 0.18 && m[WORLD_FIELDS.T]! - 0.0065 * Math.max(h, 0) > 268, texel, c);
          const rough = Math.max(amp, plain * 0.55) * (1 - 0.9 * sand) * land;
          h += ridges(p, 9000, 330 * rough, 0.85, texel, s + 100, 60) * mix(0.25, 1, near);
          h += fbm(p, 60, 1.9 * Math.min(1, rough * 1.6 + 0.05), 0.85, texel, s + 130, 0.02);
          if (sand > 0) {
            const wind = unit(cross(d, [0.3, 0.2, 1]));
            h += sand * (dunes(p, wind, 1700, texel, s + 140) * 1.5 + dunes(p, unit(mad(wind, d, 0.02)), 170, texel, s + 143) + dunes(p, wind, 0.14, texel, s + 146) * 0.6);
          }
        } else { h += fbm(p, 9000, 60, 0.8, Math.max(texel, 50), s + 100, 100); lost.v = 0; }
        stone = sat(rel * 4 + 0.1) * (1 - sand);
        c[HEIGHT_CHANNELS.a] = m[WORLD_FIELDS.T]!; c[HEIGHT_CHANNELS.b] = m[WORLD_FIELDS.rain]!; c[HEIGHT_CHANNELS.d] = sand; break;
      }
      case 'mars': {
        const cap = m[WORLD_FIELDS.flood]!, sand = m[WORLD_FIELDS.sand]!, cut = m[WORLD_FIELDS.aux]!;
        h += g.h;
        if (this.links.length && rel > 0.05) h += 0.55 * evalValley(p, V, this.links, riverOf(w), G, rel * 0.16 * (1 - cut) + 0.8 * cut * smooth(1, 0.8, cut), 4, false, texel, c);
        c[HEIGHT_CHANNELS.c] = 0;
        h += ridges(p, 12000, 260 * Math.max(rel, 0.03), 0.9, texel, s + 100, 40) + fbm(p, 40, 0.5 * (0.35 + rel), 0.8, texel, s + 130, 0.01);
        if (sand > 0) { const wind = unit(cross(d, [0.2, -0.3, 1])); h += sand * (dunes(p, wind, 520, texel, s + 140) * smooth(0.5, 0.8, sand) + dunes(p, wind, 3.1, texel, s + 143) * 0.7 + dunes(p, wind, 0.13, texel, s + 146) * 0.5); }
        if (cap > 0) { const L = 260; h += cap * (L * 0.12 * Math.sin((h + 300 * noise(p[0] / 9e4, p[1] / 9e4, p[2] / 9e4, s + 61)) / L * 6.283)); }
        lost.v += lostCraterSlope(texel, g.n1, w.craters!) * (1 - cap);
        stone = 1 - 0.85 * sand; c[HEIGHT_CHANNELS.a] = cap; c[HEIGHT_CHANNELS.b] = sat(g.fresh); c[HEIGHT_CHANNELS.d] = sand; c[HEIGHT_CHANNELS.e] = g.n1; break;
      }
      case 'moon': case 'rock': {
        const mare = m[WORLD_FIELDS.flood]!;
        h += g.h;
        if (mare > 0) h += mare * 130 * smooth(0.5, 0, Math.abs(noise(p[0] / 1.6e5, p[1] / 1.6e5, p[2] / 1.6e5, s + 70)) * 4) * shown(2e4, texel);
        h += fbm(p, w.kind === 'rock' ? 900 : 9000, w.kind === 'rock' ? 14 : mix(60, 7, mare), 0.92, texel, s + 100, 1) + fbm(p, 1, 0.012, 0.75, texel, s + 130, 0.004);
        lost.v += lostCraterSlope(texel, g.n1, w.craters!);
        stone = w.kind === 'rock' ? 1 : 0.25 + 3 * sat(g.fresh); c[HEIGHT_CHANNELS.a] = mare; c[HEIGHT_CHANNELS.b] = sat(g.fresh); c[HEIGHT_CHANNELS.e] = g.n1; break;
      }
      case 'ice': {
        const chaos = m[WORLD_FIELDS.aux]!; h += g.h; let stain = 0.05 + 0.3 * m[WORLD_FIELDS.flood]!, band = 0;
        const slow = (l: number, k: number) => noise(p[0] / l, p[1] / l, p[2] / l, s + k);
        const wob = [1, 0.35, 0.12].map((q, i) => q * slow(3e5 * q, 400 + i));
        for (const a of this.arcs) {
          const x = p[0] - a.c[0], y = p[1] - a.c[1], z = p[2] - a.c[2], u = x * a.e[0] + y * a.e[1] + z * a.e[2];
          if (Math.abs(u) > a.half) continue;
          const taper = smooth(1, 0.6, Math.abs(u) / a.half), q = d[0] * a.pole[0] + d[1] * a.pole[1] + d[2] * a.pole[2], q0 = (a.c[0] * a.pole[0] + a.c[1] * a.pole[1] + a.c[2] * a.pole[2]) / w.R;
          const bend = (wob[0]! * 0.02 + wob[1]! * 0.02 + wob[2]! * 0.02) * Math.min(a.half, 3e5);
          const off = Math.abs((q - q0) * w.R / Math.sqrt(Math.max(1 - q0 * q0, 0.05)) + bend), t = off / a.w; if (t > 4) continue;
          const v = shown(a.w * 2, texel) * taper, H = Math.min(a.H, 220);
          const pr = Math.exp(-(((t - 0.55) / 0.3) ** 2)) * 1.0 - 0.35 * Math.exp(-((t / 0.22) ** 2)) - 0.12 * Math.exp(-(((t - 1.6) / 0.5) ** 2));
          const over = v * smooth(1.2, 0.7, t); h += v * H * pr;
          stain = Math.max(stain * (1 - over * 0.6), taper * Math.min(1, a.w * 3 / texel) * a.tint * (0.95 * smooth(2.6, 0.5, t) + 0.12 * smooth(4, 2, t))); band = Math.max(band * (1 - over), over * (a.tint < 0.25 ? 1 : 0));
        }
        if (chaos > 0) {
          const S = 9000, e = cells(p[0] / S + 0.25 * slow(5000, 410), p[1] / S + 0.25 * slow(5000, 411), p[2] / S, s + 412), id = cell.id, raft = (id & 255) / 255 > 0.45 ? smooth(0.05, 0.12, cell.edge) * smooth(0.72, 0.6, e) : 0;
          const lift = 60 + 90 * ((id >>> 8) & 255) / 255 + 0.012 * (dot(p, unit(cross(d, new Rand(id).dir()))) % S), v = shown(S, texel);
          const mat = -60 + ridges(p, 2500, 34, 0.7, texel, s + 415, 5) * 1.3;
          h = mix(h, m[WORLD_FIELDS.h]! + mix(mat, lift + 0.6 * (h - m[WORLD_FIELDS.h]!), raft), chaos * v); stain = mix(stain, mix(0.75, stain, raft), chaos); if (v < 1) lost.v += 0.02 * chaos;
        }
        h += ridges(p, 700, 3.2, 0.85, texel, s + 420, 2) * (1 - 0.7 * band) + fbm(p, 2, 0.016, 0.8, texel, s + 430, 0.01);
        lost.v += 0.004; stone = 0.35; c[HEIGHT_CHANNELS.a] = sat(stain * (0.82 + 0.18 * slow(4e4, 425))); c[HEIGHT_CHANNELS.b] = chaos; c[HEIGHT_CHANNELS.c] = band; break;
      }
      case 'lava': {
        const res = evalLava(p, m, rel, texel, s, h, c);
        h = res.h; stone = res.stone; break;
      }
      case 'ocean': c[HEIGHT_CHANNELS.a] = m[WORLD_FIELDS.T]!; c[HEIGHT_CHANNELS.b] = m[WORLD_FIELDS.rain]!; break;
    }
    if (this.bumps.length && stone > 0.02) {
      const lim = stone; let top = 0;
      for (const b of this.bumps) {
        const dx = p[0] - b.p[0], dy = p[1] - b.p[1], dz = p[2] - b.p[2], q = dx * dx + dy * dy + dz * dz; if (q > b.r * b.r * 1.3) continue;
        if (((b.id >>> 9) & 255) / 255 > lim) continue;
        const f = 1 / b.r, n = 1 + 0.16 * noise(dx * f * 1.3, dy * f * 1.3, dz * f * 1.3, b.id), t = Math.sqrt(q) * f * n; if (t >= 1) continue;
        let z = (1 - t ** 3.2) ** 0.55 * 1.05;
        const r = new Rand(b.id); for (let i = 0; i < 4; i++) { const v = r.dir(); z = Math.min(z, 0.62 + 0.3 * r.u() + 0.8 * (dx * v[0] + dy * v[1] + dz * v[2]) * f); }
        z = Math.max(z, 0) * b.h * (0.9 + 0.1 * n); if (z > top) top = z;
      }
      if (top > 0) { h += top * shown(0.3, texel * 0.8); const i = w.kind === 'earth' ? HEIGHT_CHANNELS.e : HEIGHT_CHANNELS.c; if (w.kind !== 'ice' && w.kind !== 'lava') c[i] = sat(top * 14); }
    }
    c[HEIGHT_CHANNELS.slope] = Math.min(lost.v, 0.6); out.h = clamp(h, w.bottom, w.top);
  }
}

export function heightAt(w: World, d: Vector3, texel: number, out: Out = { h: 0, c: new Float64Array(CHANNELS) }): Out {
  const m = new Float64Array(FIELDS); prepare(w); macro(w, d, m); new Patch(w, d, texel, texel).at(d, m, out); return out;
}
