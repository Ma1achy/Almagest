// The height function: large-scale maps plus every finer layer, for one page (or one point) at a time.
// `open` collects the craters, cracks, rivers and rocks that can touch a patch; `at` evaluates a point of it.
import { type V3, NOISE_G2, Rand, cell, cells, clamp, cross, dot, fbm, hash4, len, lost, mad, mix, ng, noise, sat, scale, shown, smooth, sub, unit } from '../../planet-surfaces/core.ts';
import { type Crater, type Ground, TOP, basins, exposure, gather, lostCraterSlope, square, stamp } from './craters.ts';
import { Rivers, toSegment, type Node } from '../../planet-surfaces/network.ts';
import { longRays } from '../rays.ts';
import { type Column, column, dig } from '../strata.ts';
import { F, FIELDS, type World, macro, prepare, relief } from './worlds.ts';

/** Channels of a page texel beside the height. */
export const C = { slope: 0, a: 1, b: 2, c: 3, d: 4, e: 5, lower: 6, deep: 7 } as const;
export const CHANNELS = 8;
/** slope: variance of the slopes left out. Then by world:
 *  earth, ocean: a sea-level temperature, b rain, c river water, d sand, e rock or canopy (0..1, 2 = tree)
 *  mars, moon, rock: a flood or ice cap, b fresh ejecta, c rock, d sand, e exposure of the ground
 *  worlds with strata: a lava, lower and deep: rock dug from below the upper crust and from the mantle
 *  ice: a stain, b chaos, c smooth band, d frost, e -
 *  lava: a base temperature, b molten share, c age of the crust in hours (log10), d ash, e - */
export interface Out { h: number; c: Float64Array }

interface Arc { c: V3; pole: V3; e: V3; half: number; w: number; H: number; age: number; tint: number }
interface Bump { p: V3; r: number; h: number; id: number }
const rivers = new Map<World, Rivers>();
const big = new Map<World, Crater[]>();
const riverOf = (w: World) => {
  let r = rivers.get(w);
  if (!r) { const o = new Float64Array(FIELDS); r = new Rivers(w.R, w.seed + 5, w.kind === 'earth' ? 243e3 : 162e3, d => { macro(w, d, o); return o[0]!; }); rivers.set(w, r); }
  return r;
};
const LEVELS = 6;
const RELIEF = [1500, 1300, 850, 520, 300, 170];                       // m of valley depth per level on full mountains at 1 g (ours)

/** Ridged octaves whose finer parts fade on steep ground: sharp crests, smooth valley floors. */
function ridges(p: V3, l0: number, a0: number, H: number, texel: number, seed: number, lmin: number): number {
  let s = 0, a = a0, l = l0, gx = 0, gy = 0, gz = 0;
  const q = 2 ** -H;
  for (let o = 0; o < 24 && l >= lmin; o++, l *= 0.49, a *= q) {
    const w = shown(l, texel), damp = 1 / (1 + 1.6 * (gx * gx + gy * gy + gz * gz));
    if (w > 0) {
      const f = 1 / l, n = noise(p[0] * f + o * 0.7, p[1] * f + o * 0.3, p[2] * f, seed + o * 57), r = Math.sqrt(n * n + 0.01), sg = -n / r * a / l;
      s += w * damp * a * (0.8 - r);
      gx += sg * ng[0]; gy += sg * ng[1]; gz += sg * ng[2];
    }
    if (w < 1) lost.v += (1 - w * w) * NOISE_G2 * (a / l) ** 2 * 0.45;
    if (w === 0 && l < texel / 8) break;
  }
  return s;
}

/** One dune train: crests across `wind`, long windward side, lee side at the angle of rest. Mean height 0. */
function dunes(p: V3, wind: V3, l: number, texel: number, seed: number, lee = 0.62): number {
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
  constructor(w: World, centre: V3, rad: number, texel: number) {
    prepare(w); this.w = w; this.texel = texel;
    const c = scale(centre, (w.far ? w.far(unit(centre)) : w.R) / len(centre));
    if (w.craters) {
      let b = big.get(w); if (!b) { b = basins(w.R, exposure(w.age), w.craters, w.seed + 900); if (w.far) for (const k of b) k.c = scale(k.c, w.far(unit(k.c)) / w.R); big.set(w, b); }
      for (const k of b) if (len(sub(k.c, c)) < rad + 3.1 * k.R) this.craters.push(k);
      gather(c, rad, w.R, exposure(w.age), w.craters, w.seed + 901, 2 * texel, this.craters, w.far);
      this.craters.sort((x, y) => y.R - x.R);
    }
    if (w.kind === 'earth' || w.kind === 'mars') {
      const r = riverOf(w), top = w.kind === 'earth' ? LEVELS : 4;
      for (let n = 0; n < top; n++) this.links.push(r.spacing(n) > 2.5 * texel ? r.near(n, c, rad * 1.1 + r.spacing(n) * 0.3) : []);
    }
    if (w.kind === 'ice') this.cracks(c, rad);
    const o = new Float64Array(FIELDS); macro(w, unit(c), o);
    this.stones(c, rad, o);
  }

  /** Arcs of every size: a few that cross the globe, then lattice cells down to small cracks. Youngest last. */
  cracks(c: V3, rad: number): void {
    const { w, texel } = this, put = (p: V3, r: Rand, L: number, W: number, H: number) => {
      const n = unit(p), t = unit(cross(n, r.dir()));
      const bend = unit(mad(cross(n, t), n, 0.5 * r.n()));               // a small circle, not always a great one
      const a: Arc = { c: p, pole: bend, e: t, half: L * (0.6 + 0.8 * r.u()) / 2, w: W * (0.5 + r.u()), H: H * (0.5 + r.u()), age: r.u(), tint: r.u() };
      if (len(sub(p, c)) < rad + a.half + 4 * a.w) this.arcs.push(a);
    };
    const r = new Rand(w.seed + 300);
    for (let i = 0; i < 120; i++) put(scale(r.dir(), w.R), r, w.R * (0.5 + 1.3 * r.u()), 3000 + 9000 * r.u() ** 3, 150);
    for (let L = 4e5, o = 0; L > 60; L /= 2.6, o++) {
      const W = L / 70, S = L * 1.6; if (W * 2 < texel) break;
      const q = rad + L * 0.8;
      for (let z = Math.floor((c[2] - q) / S); z <= (c[2] + q) / S; z++) for (let y = Math.floor((c[1] - q) / S); y <= (c[1] + q) / S; y++) for (let x = Math.floor((c[0] - q) / S); x <= (c[0] + q) / S; x++) {
        const rr = new Rand(hash4(x, y, z, w.seed + 310 + o));
        for (let k = 0; k < 7; k++) {
          const p: V3 = [(x + rr.u()) * S, (y + rr.u()) * S, (z + rr.u()) * S], l = len(p), s = rr.s;
          if (Math.abs(l - w.R) < S / 2) put(scale(p, w.R / l), rr, L, W, 0.05 * W); else rr.s = s;
        }
      }
    }
    this.arcs.sort((a, b) => b.w - a.w || a.age - b.age);
  }

  /** Rocks, blocks and tree crowns: domes from the lattice, by size octave. */
  stones(c: V3, rad: number, o: Float64Array): void {
    const { w, texel } = this; if (texel > 3 || w.kind === 'ocean') return;
    // Share of ground covered by stones wider than D: k exp(-(1.79 + 0.152/k) D).
    const k = { earth: 0.03, mars: 0.09, moon: 0.035, ice: 0.07, lava: 0.05, ocean: 0, rock: w.blocks ?? 0.16 }[w.kind], q = 1.79 + 0.152 / k;
    void o;
    for (let D = 4; D > Math.max(0.04, 2.5 * texel); D /= 2) {
      const cover = k * (Math.exp(-q * D / 2) - Math.exp(-q * D)) + (w.kind === 'rock' ? 0.012 : 0), S = 3 * D;
      const mean = cover / (Math.PI / 4 * (0.72 * D) ** 2) * S * S, reach = rad + D;
      const n = unit(c);
      for (let z = Math.floor((c[2] - reach) / S); z <= (c[2] + reach) / S; z++) for (let y = Math.floor((c[1] - reach) / S); y <= (c[1] + reach) / S; y++) for (let x = Math.floor((c[0] - reach) / S); x <= (c[0] + reach) / S; x++) {
        const m = [(x + 0.5) * S, (y + 0.5) * S, (z + 0.5) * S]; if (w.far ? Math.abs(len(m as V3) - w.far(unit(m as V3))) > S * 4.5 : Math.abs(m[0]! * n[0] + m[1]! * n[1] + m[2]! * n[2] - w.R) > S * 1.4 + rad * rad / w.R) continue;
        const r = new Rand(hash4(x, y, z, w.seed + 700 + Math.round(D * 8)));
        for (let i = r.poisson(mean); i > 0; i--) {
          const p: V3 = [(x + r.u()) * S, (y + r.u()) * S, (z + r.u()) * S], l = len(p), d = D * (0.5 + 0.5 * r.u()), tall = 0.35 + 0.4 * r.u();
          const r0 = w.far ? w.far(scale(p, 1 / l)) : w.R; if (Math.abs(l - r0) * (w.far ? square(w.far, scale(p, 1 / l)) : 1) < S / 2) this.bumps.push({ p: scale(p, r0 / l), r: d / 2, h: d * tall, id: r.s });
        }
      }
    }
  }

  /** Narrow the lists to what can touch a ball inside the patch. Links are kept if within one valley of the nearest one. */
  all: { craters: Crater[]; links: Node[][]; arcs: Arc[]; bumps: Bump[] } | null = null;
  focus(d: V3, rad: number): void {
    const a = this.all ??= { craters: this.craters, links: this.links, arcs: this.arcs, bumps: this.bumps }, w = this.w, p = scale(d, w.far ? w.far(d) : w.R), far = (q: V3) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    this.craters = a.craters.filter(k => far(k.c) < rad + 3 * k.R);
    this.arcs = a.arcs.filter(k => { const l = far(k.c); if (l > rad + k.half + 5 * k.w) return false; const q0 = dot(k.c, k.pole) / w.R; return Math.abs(dot(d, k.pole) - q0) * w.R / Math.sqrt(Math.max(1 - q0 * q0, 0.05)) < rad * 3 + 5 * k.w + 0.12 * Math.min(k.half, 3e5); });
    this.bumps = a.bumps.filter(k => far(k.p) < rad + 1.2 * k.r);
    if (a.links.length) { const r = riverOf(w); this.links = a.links.map((L, n) => { const reach = rad + 0.45 * r.spacing(n) + 14000 * Math.min(1, r.spacing(n) / 3e4) + 0.25 * r.spacing(n); return L.filter(k => toSegment(p, k) < reach); }); }
  }

  /** Airless ground in the order it was made: old craters, then lava up to its level, then young craters.
   *  What each crater throws out comes from the column under it. */
  strata(d: V3, p: V3, m: Float64Array, out: Out): void {
    const { w, texel } = this, c = out.c, s = w.seed, nf = m[F.rain]!, level = m[F.aux]!, l = w.craters!, rock = w.kind === 'rock';
    const col: Column = column(m[F.h]!, 0), S = [0, 0, 0], g: Ground = { h: 0, n1: m[F.n1]!, fresh: 0, cover: [] }, y: Ground = { h: 0, n1: 0, fresh: 0, cover: [] };
    let wideH = 0; const run = (young: boolean, G: Ground, base: number) => { for (const k of this.craters) {
      if ((k.n1 <= nf && k.R < TOP / 2) !== young) continue;            // the great basins are all older than the seas
      const dx = p[0] - k.c[0], dy = p[1] - k.c[1], dz = p[2] - k.c[2], q = dx * dx + dy * dy + dz * dz; if (q >= 9 * k.R * k.R) continue;
      const was = G.h; stamp(k, Math.sqrt(q), [dx, dy, dz], texel, G, base); if (k.R > 0.055 * w.R) wideH += G.h - was; if (G.w! > 0) dig(k, G.r!, G.w!, col, l, S);
    } };
    run(false, g, m[F.n1]!);
    // Ours: what rises square to a steep face rises more along the way out.
    const more = w.far ? 1 / square(w.far, d) : 1; let h = m[F.h]! + more * (g.h + fbm(p, rock ? w.R / 10 : 9000, rock ? w.R / 650 : 60, 0.92, texel, s + 100, 1));
    // lava rises only where the crust is thin: in the great basins, and where the maps say so
    let open = m[F.sand]!; if (open < 1) for (const k of this.craters) { if (k.R < TOP / 2) continue; const r = Math.hypot(p[0] - k.c[0], p[1] - k.c[1], p[2] - k.c[2]) / k.R; if (r < 1.5) open = Math.max(open, smooth(1.5, 0.85, r) * smooth(1.1e5, 2.6e5, k.R) ** 0.5); }
    // and only where the whole region lies low: single craters do not reach the melt
    open *= smooth(-1100, 100, level - m[F.h]! - wideH); const top = level - 3800 * (1 - open), over = top - h, f = smooth(-0.5, 0.5, over / Math.max(16, 0.012 * texel)); col.lava = Math.max(0, over);
    y.n1 = mix(g.n1, Math.min(g.n1, nf), f); S[0] = mix(S[0]!, 1, f); S[1]! *= 1 - f; S[2]! *= 1 - f;
    if (f > 0) h = mix(h, top + 90 * smooth(0.5, 0, Math.abs(noise(p[0] / 1.6e5, p[1] / 1.6e5, p[2] / 1.6e5, s + 70)) * 4) * shown(2e4, texel) + fbm(p, 9000, 7, 0.92, texel, s + 100, 1), f);
    run(true, y, 1e9); if (w.geo!.rays) y.fresh += longRays(w, p, texel); h += more * (y.h + fbm(p, 1, 0.012, 0.75, texel, s + 130, 0.004));
    lost.v += lostCraterSlope(texel, y.n1, l);
    c[C.a] = S[0]!; c[C.lower] = S[1]!; c[C.deep] = S[2]!; c[C.b] = sat(g.fresh * (1 - f) + y.fresh); c[C.e] = y.n1; c[C.slope] = Math.min(lost.v, 0.6); this.rocks(p, rock ? 1 : 0.25 + 3 * c[C.b]!, out, h);
  }
  /** Stones on top: used by `strata`. */
  rocks(p: V3, lim: number, out: Out, h: number): void {
    let top = 0; const w = this.w;
    for (const b of this.bumps) {
      const dx = p[0] - b.p[0], dy = p[1] - b.p[1], dz = p[2] - b.p[2], q = dx * dx + dy * dy + dz * dz; if (q > b.r * b.r * 1.3 || ((b.id >>> 9) & 255) / 255 > lim) continue;
      const f = 1 / b.r, n = 1 + 0.16 * noise(dx * f * 1.3, dy * f * 1.3, dz * f * 1.3, b.id), t = Math.sqrt(q) * f * n; if (t >= 1) continue;
      let z = (1 - t ** 3.2) ** 0.55 * 1.05; const r = new Rand(b.id); for (let i = 0; i < 4; i++) { const v = r.dir(); z = Math.min(z, 0.62 + 0.3 * r.u() + 0.8 * (dx * v[0] + dy * v[1] + dz * v[2]) * f); }
      z = Math.max(z, 0) * b.h * (0.9 + 0.1 * n); if (z > top) top = z;
    }
    if (top > 0) { h += top * shown(0.3, this.texel * 0.8); out.c[C.c] = sat(top * 14); } out.h = clamp(h, w.bottom, w.top);
  }

  /** Height and channels at direction d (unit), given the large-scale fields there. */
  at(d: V3, m: Float64Array, out: Out): void {
    const { w, texel } = this, p = scale(d, w.far ? w.far(d) : w.R), s = w.seed, c = out.c, G = relief(w.g);
    let h = m[F.h]!; const rel = m[F.relief]!; lost.v = 0; c.fill(0);
    const V: V3 = [0, 0, 0];
    if (this.links.length) {
      // the same bent coordinates for every level, so that tributaries meet their rivers
      let k = 0;
      for (let l = 9e4; l > 700; l /= 3.1, k++) { const u = shown(l, texel) * l * 0.055, f = 1 / l; if (u > 0) { V[0] += u * noise(p[0] * f, p[1] * f, p[2] * f, s + 200 + k); V[1] += u * noise(p[0] * f + 9, p[1] * f, p[2] * f, s + 220 + k); V[2] += u * noise(p[0] * f, p[1] * f + 9, p[2] * f, s + 240 + k); } }
    }
    const g: Ground = { h: 0, n1: m[F.n1]!, fresh: 0, cover: [] };
    if (w.geo?.strata) { this.strata(d, p, m, out); return; }
    if (this.craters.length) for (const k of this.craters) {
      const dx = p[0] - k.c[0], dy = p[1] - k.c[1], dz = p[2] - k.c[2], q = dx * dx + dy * dy + dz * dz;
      if (q < 9 * k.R * k.R) stamp(k, Math.sqrt(q), [dx, dy, dz], texel, g, m[F.n1]!);
    }
    let stone = 0;
    const valley = (amp: number, top: number, wet: boolean) => {
      const r = riverOf(w), q: V3 = [p[0] + V[0], p[1] + V[1], p[2] + V[2]];
      let v = 0, water = 0;
      for (let n = 0; n < top; n++) {
        const L = this.links[n]!, S = r.spacing(n), half = 0.42 * S, wide = 2.6 * (S / 1000) ** 1.25;
        const A = RELIEF[n]! * G * amp; let t = 0.62;
        if (S > 2.5 * texel) {
          let dd = 1e30; for (const k of L) { const e = toSegment(q, k); if (e < dd) dd = e; }
          const x = Math.max(0, dd - wide * 3) / half; t = x >= 1 ? 1 : x ** 0.85 * (1.35 - 0.35 * x);
          if (wet && dd < wide * 1.5 + texel) water = Math.max(water, sat((wide - dd) / Math.max(texel, 0.2 * wide) + 0.5) * Math.min(1, wide / texel * 1.5));
        } else lost.v += (A / half) ** 2 * 0.5;
        v += A * (t - 0.62);
      }
      c[C.c] = water; return v;
    };
    switch (w.kind) {
      case 'earth': {
        const land = m[F.aux]!, sand = m[F.sand]!, amp = rel, plain = 0.06;
        if (land > 0.02) {
          const near = smooth(-40, 250, h);
          h += near * valley(Math.max(amp, plain * 0.4), LEVELS, m[F.rain]! > 0.18 && m[F.T]! - 0.0065 * Math.max(h, 0) > 268);
          const rough = Math.max(amp, plain * 0.55) * (1 - 0.9 * sand) * land;
          h += ridges(p, 9000, 330 * rough, 0.85, texel, s + 100, 60) * mix(0.25, 1, near);
          h += fbm(p, 60, 1.9 * Math.min(1, rough * 1.6 + 0.05), 0.85, texel, s + 130, 0.02);
          if (sand > 0) {
            const wind = unit(cross(d, [0.3, 0.2, 1]));
            h += sand * (dunes(p, wind, 1700, texel, s + 140) * 1.5 + dunes(p, unit(mad(wind, d, 0.02)), 170, texel, s + 143) + dunes(p, wind, 0.14, texel, s + 146) * 0.6);
          }
        } else { h += fbm(p, 9000, 60, 0.8, Math.max(texel, 50), s + 100, 100); lost.v = 0; }
        stone = sat(rel * 4 + 0.1) * (1 - sand);
        c[C.a] = m[F.T]!; c[C.b] = m[F.rain]!; c[C.d] = sand; break;
      }
      case 'mars': {
        const cap = m[F.flood]!, sand = m[F.sand]!, cut = m[F.aux]!;
        h += g.h;
        if (this.links.length && rel > 0.05) h += 0.55 * valley(rel * 0.16 * (1 - cut) + 0.8 * cut * smooth(1, 0.8, cut), 4, false);
        c[C.c] = 0;
        h += ridges(p, 12000, 260 * Math.max(rel, 0.03), 0.9, texel, s + 100, 40) + fbm(p, 40, 0.5 * (0.35 + rel), 0.8, texel, s + 130, 0.01);
        if (sand > 0) { const wind = unit(cross(d, [0.2, -0.3, 1])); h += sand * (dunes(p, wind, 520, texel, s + 140) * smooth(0.5, 0.8, sand) + dunes(p, wind, 3.1, texel, s + 143) * 0.7 + dunes(p, wind, 0.13, texel, s + 146) * 0.5); }
        if (cap > 0) { const L = 260; h += cap * (L * 0.12 * Math.sin((h + 300 * noise(p[0] / 9e4, p[1] / 9e4, p[2] / 9e4, s + 61)) / L * 6.283)); }
        lost.v += lostCraterSlope(texel, g.n1, w.craters!) * (1 - cap);
        stone = 1 - 0.85 * sand; c[C.a] = cap; c[C.b] = sat(g.fresh); c[C.d] = sand; c[C.e] = g.n1; break;
      }
      case 'moon': case 'rock': {
        const mare = m[F.flood]!;
        h += g.h;
        // buried old ground and wrinkle ridges on the plains; rolling soil everywhere
        if (mare > 0) h += mare * 130 * smooth(0.5, 0, Math.abs(noise(p[0] / 1.6e5, p[1] / 1.6e5, p[2] / 1.6e5, s + 70)) * 4) * shown(2e4, texel);
        h += fbm(p, w.kind === 'rock' ? 900 : 9000, w.kind === 'rock' ? 14 : mix(60, 7, mare), 0.92, texel, s + 100, 1) + fbm(p, 1, 0.012, 0.75, texel, s + 130, 0.004);
        lost.v += lostCraterSlope(texel, g.n1, w.craters!);
        stone = w.kind === 'rock' ? 1 : 0.25 + 3 * sat(g.fresh); c[C.a] = mare; c[C.b] = sat(g.fresh); c[C.e] = g.n1; break;
      }
      case 'ice': {
        const chaos = m[F.aux]!; h += g.h; let stain = 0.05 + 0.3 * m[F.flood]!, band = 0;
        const slow = (l: number, k: number) => noise(p[0] / l, p[1] / l, p[2] / l, s + k);
        const wob = [1, 0.35, 0.12].map((q, i) => q * slow(3e5 * q, 400 + i));
        for (const a of this.arcs) {
          const x = p[0] - a.c[0], y = p[1] - a.c[1], z = p[2] - a.c[2], u = x * a.e[0] + y * a.e[1] + z * a.e[2];
          if (Math.abs(u) > a.half) continue;
          const taper = smooth(1, 0.6, Math.abs(u) / a.half), q = d[0] * a.pole[0] + d[1] * a.pole[1] + d[2] * a.pole[2], q0 = (a.c[0] * a.pole[0] + a.c[1] * a.pole[1] + a.c[2] * a.pole[2]) / w.R;
          const bend = (wob[0]! * 0.02 + wob[1]! * 0.02 + wob[2]! * 0.02) * Math.min(a.half, 3e5);
          const off = Math.abs((q - q0) * w.R / Math.sqrt(Math.max(1 - q0 * q0, 0.05)) + bend), t = off / a.w; if (t > 4) continue;
          const v = shown(a.w * 2, texel) * taper, H = Math.min(a.H, 220);
          // two crests with a trough between; what lay under it is remade
          const pr = Math.exp(-(((t - 0.55) / 0.3) ** 2)) * 1.0 - 0.35 * Math.exp(-((t / 0.22) ** 2)) - 0.12 * Math.exp(-(((t - 1.6) / 0.5) ** 2));
          const over = v * smooth(1.2, 0.7, t); h += v * H * pr;
          stain = Math.max(stain * (1 - over * 0.6), taper * Math.min(1, a.w * 3 / texel) * a.tint * (0.95 * smooth(2.6, 0.5, t) + 0.12 * smooth(4, 2, t))); band = Math.max(band * (1 - over), over * (a.tint < 0.25 ? 1 : 0));
        }
        if (chaos > 0) {
          // rafts of old ice, tilted and shifted, in low rough matrix
          const S = 9000, e = cells(p[0] / S + 0.25 * slow(5000, 410), p[1] / S + 0.25 * slow(5000, 411), p[2] / S, s + 412), id = cell.id, raft = (id & 255) / 255 > 0.45 ? smooth(0.05, 0.12, cell.edge) * smooth(0.72, 0.6, e) : 0;
          const lift = 60 + 90 * ((id >>> 8) & 255) / 255 + 0.012 * (dot(p, unit(cross(d, new Rand(id).dir()))) % S), v = shown(S, texel);
          const mat = -60 + ridges(p, 2500, 34, 0.7, texel, s + 415, 5) * 1.3;
          h = mix(h, m[F.h]! + mix(mat, lift + 0.6 * (h - m[F.h]!), raft), chaos * v); stain = mix(stain, mix(0.75, stain, raft), chaos); if (v < 1) lost.v += 0.02 * chaos;
        }
        h += ridges(p, 700, 3.2, 0.85, texel, s + 420, 2) * (1 - 0.7 * band) + fbm(p, 2, 0.016, 0.8, texel, s + 430, 0.01);
        lost.v += 0.004; stone = 0.35; c[C.a] = sat(stain * (0.82 + 0.18 * slow(4e4, 425))); c[C.b] = chaos; c[C.c] = band; break;
      }
      case 'lava': {
        const T0 = m[F.T]!; let melt = m[F.flood]!;
        // open lakes in pits, one per 45 km cell at most, commoner where the ground is young
        const LS = 45e3; cells(p[0] / LS, p[1] / LS, p[2] / LS, s + 90); const lid = cell.id, lr = LS * (0.035 + 0.075 * ((lid >>> 8) & 255) / 255), ld = cell.f1 * LS * (1 + 0.13 * noise(p[0] / 5000, p[1] / 5000, p[2] / 5000, s + 91)) / lr, chance = Math.min(1, 0.15 + 0.9 * rel), sv0 = shown(lr * 1.5, texel), has = (lid & 255) / 255 < chance ? sv0 : 0;
        const pool = has * smooth(1.03, 0.97, ld);
        const fv = shown(6e4, texel), flow = fv * noise(p[0] / 6e4, p[1] / 6e4, p[2] / 6e4, s + 80), lobe = noise(p[0] / 2100 + flow, p[1] / 2100, p[2] / 2100, s + 81);
        h += (1 - melt) * (ridges(p, 26000, 420 * rel, 0.85, texel, s + 100, 50) + fbm(p, 30, 0.22, 0.8, texel, s + 130, 0.01) + 6 * smooth(0, 0.35, lobe) * shown(700, texel));
        if (has > 0) { h += has * (1 - melt) * (ld < 1.03 ? 0 : 160 * ld ** -2.2 * smooth(6, 2, ld)); h = mix(h, m[F.h]! - 240, pool); melt = Math.max(melt, pool); }
        // crust in plates of three sizes; walls between plates are where the melt shows
        let gap = 0, old = 0, wsum = 0, mean = 0;
        for (const [S, wd, sh] of [[2600, 0.03, 1], [240, 0.035, 0.75], [17, 0.045, 0.5]] as [number, number, number][]) {
          const v = shown(S * 0.35, texel), whole = 1.7 * wd * sh; mean = 1 - (1 - mean) * (1 - whole);
          if (v > 0) {
            const j = 0.17 * noise(p[0] / S * 1.4, p[1] / S * 1.4, p[2] / S * 1.4, s + 84) + 0.03 * noise(p[0] / S * 6, p[1] / S * 6, p[2] / S * 6, s + 83); cells(p[0] / S + j, p[1] / S - j, p[2] / S, s + 85 + (S | 0));
            const open2 = ((cell.id >>> 4) & 255) / 255 < sh ? 1 : 0.15, x = cell.edge / (wd * open2 + 1e-6), soft = Math.max(0.35, texel / (S * wd));
            const e = smooth(1 + soft, 1 - Math.min(soft, 0.9), x); gap = Math.max(gap, mix(whole, e, v)); old += v * (cell.id & 255) / 255; wsum += v;
            h += melt * v * Math.min(1.2, S * 0.002) * (smooth(0, 3, x) - 0.6);
          } else gap = Math.max(gap, whole);
        }
        const active = Math.max(melt, smooth(0.55, 0.9, m[F.aux]!), 0.5 * mix(0.03, smooth(1.6, 2.0, flow) * smooth(0.1, 0.5, lobe), fv * shown(4e3, texel)));
        // Lakes too small to draw: a slice through the 3D cells holds 4/3 pi <r^3> of its area in lakes, r their radius in cells.
        const hidden = (1 - melt) * (1 - sv0) * chance * 4.18879 * 4.83e-4;
        c[C.a] = T0; c[C.b] = gap * active + hidden * mean; c[C.c] = active > 0.02 ? mix(4.5, -0.6 + 2.2 * (wsum > 0 ? old / wsum : 0.5), smooth(0, 0.35, active)) : hidden > 0 ? 5.5 : 6; c[C.d] = smooth(0.3, 2.2, 1.1 * noise(p[0] / 1.5e6, p[1] / 1.5e6, p[2] / 1.5e6, s + 87) + 0.6 * fbm(p, 4e5, 1, 0.6, texel, s + 88, 2e4)); lost.v = Math.min(lost.v, 0.3); stone = 1 - melt; break;
      }
      case 'ocean': c[C.a] = m[F.T]!; c[C.b] = m[F.rain]!; break;
    }
    // stones: domes with a few flat faces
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
      if (top > 0) { h += top * shown(0.3, texel * 0.8); const i = w.kind === 'earth' ? C.e : C.c; if (w.kind !== 'ice' && w.kind !== 'lava') c[i] = sat(top * 14); }
    }
    c[C.slope] = Math.min(lost.v, 0.6); out.h = clamp(h, w.bottom, w.top);
  }
}

/** Height at one place alone, at a given texel. Slow; for tests and statistics. */
export function heightAt(w: World, d: V3, texel: number, out: Out = { h: 0, c: new Float64Array(CHANNELS) }): Out {
  const m = new Float64Array(FIELDS); prepare(w); macro(w, d, m); new Patch(w, d, texel, texel).at(d, m, out); return out;
}
