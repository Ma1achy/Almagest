import { atOnce } from '../../../../core/workers/steps';
import { stampPatchCraters } from '../../terrain/craters-stamp';
import { type Vector3, Rand, cell, cells, clamp, cross, dot, fbm, hash4, len, lost, mix, noise, sat, scale, shown, sector, smooth, faceU, sub, faceV, unit } from '../core.ts';
import { type Crater, type Ground, basins, gatherSteps, lostCraterSlope, stamp } from './craters.ts';
import { raysAt, raysNear, raySteps, haloSteps, bared } from './mare.ts';
import { eruptionSteps, eruptionsNear, lavaAt } from './lavas.ts';
import { ventSteps, ventsNear, type Vents } from './vents.ts';
import { fallenBlocks, thrownBlocks, track, tracksAt } from './tracks.ts';
import { Highland, hillsAt, pondLevel, highlandAt, type HighlandPoint } from './highland';
import { type Node } from '../network.ts';
import { type Arc, type Bump, type Round, LEVELS, patchCraterSteps, evalLava, evalValley, focusPatch, makeRiverCache, putArc, ridges, warpLinks } from './height-parts.ts';
import { type Ground as MapGround, ground } from '../../terrain/relief/sample.ts';
import { Land } from '../../terrain/relief/surface.ts';
import { earthSource } from '../../terrain/relief/sources.ts';
import { windEast } from '../climate.ts';
import { gullies, lostGullySlope } from '../../terrain/relief/detail.ts';
import { COVER, lattice, stands } from '../../terrain/relief/detail/rocks.ts';
import { sand as SAND, sea as sandSea } from '../../terrain/relief/detail/sand.ts';
import { type Cone, coneShare, hull, volcanoes, yardangs } from '../../terrain/relief/forms.ts';
import { cell2, cells2, crust, plain } from '../../terrain/relief/detail/lavafield.ts';
import { type Floor, floorAt, top as FLOOR } from '../../terrain/cover/floor.ts';
import { flat } from '../../terrain/cover/noise.ts';
import { bedAt, column, fold } from '../../terrain/relief/beds.ts';
import { WORLD_FIELDS, FIELDS, type World, macro, prepare, relief } from '../worlds.ts';

export const HEIGHT_CHANNELS = { slope: 0, a: 1, b: 2, c: 3, d: 4, e: 5, tint: 6, crystal: 7, ice: 8, fresh: 9, stone: 10, damp: 11 } as const;
export const CHANNELS = 12;
// source: geometry, a round place of this many texels across its half is as wide as one square texel
const HOLDS = 1 / Math.sqrt(Math.PI);
export interface Out { h: number; c: Float64Array }

const big = new WeakMap<World, Crater[]>();
const riverOf = makeRiverCache(macro);
const lands = new WeakMap<World, Land>();
export const landOf = (w: World): Land => {
  let l = lands.get(w); if (!l) { l = new Land(earthSource(w), 384, () => {}); lands.set(w, l); } return l;
};
const MG: MapGround = { h: 0, A: 0, water: 0, arm: 0, ice: 0, fresh: 0, Aw: 0, broad: 0, dx: 1, slope: 0, g: [0, 0, 0] };
const MG2: MapGround = { ...MG, g: [0, 0, 0] };

const twin = (t: number) => { const a = (t - 0.55) / 0.34, b = t / 0.2, c = (t - 1.75) / 0.45; return Math.exp(-a * a) - 0.4 * Math.exp(-b * b) - 0.1 * Math.exp(-c * c); };
const RIDGE_AXES: Vector3[] = Array.from({ length: 9 }, (_, i) => { const r = new Rand(3100 + i * 17); return r.dir(); });
const wind = { x: 0, y: 0 };
const downwind = (d: Vector3, R: number, east: number) => { const lat = Math.asin(clamp(d[2], -1, 1)); wind.x = R * east * Math.atan2(d[1], d[0]) * Math.cos(lat); wind.y = R * lat; };
export const PEBBLES: Record<string, Floor> = { mars: { stone: 0.07, cover: 0.3, sharp: 0.75, wash: 0, shrub: 0, shrubs: 0, tuft: 0, rough: 0.012, seed: 40 }, earth: { stone: 0.09, cover: 0.3, sharp: 0.5, wash: 0, shrub: 0, shrubs: 0, tuft: 0, rough: 0.05, seed: 41 } };
function* patchGround(w: World, centre: Vector3, rad: number, texel: number, page?: Round) {
  prepare(w);
  const c = scale(centre, w.R / len(centre)), craters: Crater[] = [];
  yield* patchCraterSteps(w, c, rad, texel, big, basins, gatherSteps, craters, page);
  const vents = w.kind === 'moon' ? yield* ventSteps(w, texel) : undefined;
  const rays = vents ? raysNear(yield* raySteps(w), c, rad) : [];
  const halos = vents && !page?.horizon ? yield* haloSteps(w, c, rad, texel, page) : [];
  const eruptions = vents ? eruptionsNear(yield* eruptionSteps(w), c, rad) : [];
  return { c, craters, vents, rays, halos, eruptions };
}

export function* patchSteps(...args: Parameters<typeof patchGround>): Generator<void, Patch> {
  const opened = yield* patchGround(...args);
  const [w, centre, rad, texel, page] = args;
  const patch = new Patch(w, centre, rad, texel, page, opened);
  if (opened.vents && typeof document === 'undefined') patch.highland = new Highland(patch);
  return patch;
}

export class Patch {
  w: World; texel: number; cones: Cone[] = []; craters: Crater[] = []; rays: ReturnType<typeof raysNear> = []; halos: ReturnType<typeof raysNear> = []; eruptions: ReturnType<typeof eruptionsNear> = []; vents: Vents | null = null; links: Node[][] = []; arcs: Arc[] = []; bumps: Bump[] = [];
  highland?: Highland;
  constructor(w: World, centre: Vector3, rad: number, texel: number, page?: Round, opened = atOnce(patchGround(w, centre, rad, texel, page))) {
    this.w = w; this.texel = texel;
    const { c, craters } = opened;
    this.craters = craters;
    if (opened.vents) { this.rays = opened.rays; this.halos = opened.halos; this.eruptions = opened.eruptions; this.vents = ventsNear(w, c, rad, texel, opened.vents); this.fill(); }
    if (w.kind === 'mars') {
      const r = riverOf(w), top = 4; void LEVELS;
      for (let n = 0; n < top; n++) this.links.push(r.spacing(n) > 2.5 * texel ? r.near(n, c, rad * 1.1 + r.spacing(n) * 0.3) : []);
    }
    if (w.kind === 'ice') this.cracks(c, rad);
    if (w.kind === 'earth') this.cones = volcanoes(w).filter(k => len(sub(k.c, c)) < rad + 1.2 * k.r);
    const o = new Float64Array(FIELDS); macro(w, unit(c), o);
    this.stones(c, rad, o);
  }

  ponds: { k: Crater; level: number }[] = [];
  fill(): void {
    const { w } = this, m = new Float64Array(FIELDS);
    const eruptions = atOnce(eruptionSteps(w));
    for (let i = 0; i < this.craters.length; i++) {
      const source = this.craters[i]!;
      if (source.R < Math.max(2500, this.texel)) break;
      // source: OURS, what a crater lies on is the same whoever asks, so it is asked for once
      if (source.hillsM === undefined) {
        macro(w, unit(source.c), m);
        const top = lavaAt(eruptions, scale(unit(source.c), w.R), w.seed);
        source.hillsM = hillsAt(source, w.seed); source.thin = m[WORLD_FIELDS.flood]!; source.lavaN1 = top.n1; source.lavaM = top.levelM;
      }
      const k = this.craters[i] = { ...source }, level = pondLevel(this.ponds, scale(unit(k.c), w.R), k.lavaM!);
      this.ponds.push({ k, level });
    }
  }
  cracks(c: Vector3, rad: number): void {
    const { w } = this, r = new Rand(w.seed + 300);
    for (let i = 0; i < 150; i++) putArc(scale(r.dir(), w.R), r, w.R * (0.35 + 1.5 * r.u()), 350 + 2600 * r.u() ** 3, 0, c, rad, this.arcs);
    for (const q of this.arcs) q.H = Math.min(260, 0.075 * q.w + 30) * (0.7 + 0.6 * q.age);
    this.arcs.sort((a, b) => b.w - a.w || a.age - b.age);
  }

  stones(c: Vector3, rad: number, o: Float64Array): void {
    const { w, texel } = this; if (texel > 3 || w.kind === 'ocean') return;
    void o; if (w.kind === 'ice' && o[WORLD_FIELDS.aux]! < 0.02) return;
    for (let D = 4; D > Math.max(0.014, 2.5 * texel); D /= 2) lattice(w.kind, w.R, w.seed, D, c, rad + (D >= 0.25 ? 4 : 1) * D, s => this.bumps.push(s));
    if (w.kind === 'moon') { thrownBlocks(w, this.craters, c, rad, texel, this.bumps); fallenBlocks(this.craters, c, rad, texel, this.bumps); }
  }

  all: { eruptions: ReturnType<typeof eruptionsNear>; rays: ReturnType<typeof raysNear>; halos: ReturnType<typeof raysNear>; craters: Crater[]; links: Node[][]; arcs: Arc[]; bumps: Bump[] } | null = null;
  focus(d: Vector3, rad: number): void {
    const a = this.all ??= { eruptions: this.eruptions, rays: this.rays, halos: this.halos, craters: this.craters, links: this.links, arcs: this.arcs, bumps: this.bumps };
    const f = focusPatch(this.w, a, d, rad, k => Math.max((k.r > 0.05 ? 8 : 1.8) * k.r, k.thrown ? HOLDS * this.texel : 0), riverOf, this.texel);
    if (a.rays.length) this.rays = raysNear(a.rays, scale(d, this.w.R), rad);
    if (a.eruptions.length) this.eruptions = eruptionsNear(a.eruptions, scale(d, this.w.R), rad);
    if (a.halos.length) this.halos = raysNear(a.halos, scale(d, this.w.R), rad);
    // source: OURS, over so small a piece of ground the share hardly changes
    if (this.rays.length && this.texel <= 4) { raysAt(this.rays, scale(d, this.w.R), this.w.seed, this.texel); this.own = bared.own; }
    this.craters = f.craters; this.links = f.links; this.arcs = f.arcs; this.bumps = f.bumps;
  }

  known: number | null = null;
  own = 1;
  broad(d: Vector3, m: Float64Array, ask = false): number | null {
    const { w, texel } = this;
    // source: OURS, the finest patches of rays are four hundred metres wide: on fine pages they are asked for on the coarse grid
    if (w.kind === 'moon') return texel > 4 ? null : ask ? 0 : raysAt(this.rays, scale(d, w.R), w.seed, texel);
    if (w.kind !== 'mars' || texel > 0.7) return null; if (ask) return 0; const p = scale(d, w.R), rel = m[WORLD_FIELDS.relief]!;
    return ridges(p, 12000, 260 * Math.max(rel, 0.03), 0.9, texel, w.seed + 100, 40);
  }
  at(d: Vector3, m: Float64Array, out: Out, horizon = false, ready?: HighlandPoint): void {
    const { w, texel } = this, p = ready?.p ?? scale(d, w.R), s = w.seed, c = out.c, G = relief(w.g);
    let h = m[WORLD_FIELDS.h]!; const rel = m[WORLD_FIELDS.relief]!; lost.v = 0; c.fill(0);
    const V: Vector3 = this.links.length ? warpLinks(p, texel, s) : [0, 0, 0];
    const heightAlone = horizon && !this.bumps.length;
    const surface = ready ?? (this.vents ? highlandAt(this, p, m, heightAlone) : undefined);
    const g: Ground = surface?.g ?? { h: 0, n1: m[WORLD_FIELDS.n1]!, fresh: 0, cover: [] };
    if (!surface) stampPatchCraters(this.craters, p, texel, g, m[WORLD_FIELDS.n1]!, stamp, 0);
    let stone = 0;
    switch (w.kind) {
      case 'earth': {
        const land = landOf(w), g = ground(land, d, texel, MG), sand = m[WORLD_FIELDS.sand]!; let talus = 0; const buried = smooth(0.02, 0.3, sand); h = g.h;
        if (sand > 0.03 && h > 0 && texel < 200) { const { water, ice } = g, low = ground(land, d, 420, MG2); if (low.h > 0) { const k = smooth(0.03, 0.3, sand) * (1 - sat(water)) * (1 - smooth(2, 25, ice)); h = mix(h, low.h, k); for (let q = 0; q < 3; q++) g.g[q] = mix(g.g[q]!, low.g[q]!, k); g.broad = mix(g.broad, low.broad, k); g.A = mix(g.A, 0, k); } }
        const inp = land.inputs(d), slope = len(g.g);
        if (h > 0) {
          const icy = smooth(2, 25, g.ice); talus = smooth(0.25, 0.6, g.fresh) * smooth(0.35, 0.5, slope) * (1 - icy); const sharp = (1 - 0.85 * sand) * (1 - icy) * (1 - 0.93 * talus), wet = g.water;
          h += gullies(p, d, g.g, Math.min(4.5 * g.dx, 260), texel, 1.2, s + 100, sharp * (1 - wet) * (1 + 0.9 * inp.arid) * smooth(0.06, 0.3, g.broad)); lost.v += lostGullySlope();
          const col = column(s), y = h - fold(p, inp.along, inp.strain, s), b = col.beds[bedAt(col, y)]!, soft = 1 - inp.crystal, on = shown(30, texel) * smooth(0.45, 0.8, slope) * smooth(0.12, 0.4, g.broad) * soft * (1 - icy); if (on > 0) h += on * 9 * (b.hard - 0.6) * smooth(0, 3, Math.min(b.top - ((y % 3072) + 3072) % 3072, ((y % 3072) + 3072) % 3072 - b.top + b.thick));
          const vol = this.cones.length ? coneShare(this.cones, p) : 0; c[HEIGHT_CHANNELS.tint] = b.tint + 2 * vol * smooth(0.1, 0.3, vol); c[HEIGHT_CHANNELS.crystal] = Math.max(inp.crystal, smooth(0.1, 0.3, vol));
          h += fbm(p, 22, 0.06 * (1 - 0.97 * buried) + 1.9 * smooth(0.35, 1.0, slope) * smooth(0.05, 0.3, g.broad) * sharp, 0.8, texel, s + 130, 0.01);
          { const rocky = smooth(0.3, 0.7, g.broad) * smooth(0.2, 0.5, slope) * sharp * (1 - 0.7 * wet) * (0.35 + 0.65 * Math.max(inp.crystal, 0.6 * inp.arid)); if (rocky > 0.02) h += rocky * ridges(p, 210, 15, 0.82, texel, s + 170, 3); }
          downwind(d, w.R, windEast(d[2], 1) >= 0 ? 1 : -1);
          if (sand > 0) { const on = smooth(0.03, 0.35, sand); sandSea(wind.x, wind.y, 1150, smooth(0.5, 0.9, noise(p[0] / 1.3e5, p[1] / 1.3e5, p[2] / 1.3e5, s + 147)), texel, s + 140); h += on * SAND.h; lost.v += on * SAND.lost; c[HEIGHT_CHANNELS.fresh] = 0; c[HEIGHT_CHANNELS.tint] = b.tint; g.fresh = 0; c[HEIGHT_CHANNELS.damp] = 0; }
          { const dry = smooth(0.8, 0.97, inp.arid) * smooth(0.35, 0.05, sand) * (1 - smooth(0.2, 0.5, inp.crystal)) * smooth(0.12, 0.05, g.broad) * smooth(0.1, 0.5, noise(p[0] / 4.2e4, p[1] / 4.2e4, p[2] / 4.2e4, s + 148)) * (1 - sat(wet)), v = shown(26, texel) * dry; if (dry > 0) { if (v > 0) { yardangs(wind.x, wind.y, 30, s + 149); h += v * hull.h; c[HEIGHT_CHANNELS.fresh] = 0; lost.v += (1 - v) * 0.03; g.fresh = 0; } else lost.v += 0.03 * dry; } }
          if (icy > 0) h += icy * (ridges(p, 420, 5, 0.8, texel, s + 160, 8) + 0.6 * gullies(p, d, cross(d, g.g), 90, texel, 20, s + 161, 0.35 * smooth(0.05, 0.25, slope)));
          c[HEIGHT_CHANNELS.c] = wet; c[HEIGHT_CHANNELS.ice] = icy; c[HEIGHT_CHANNELS.fresh] = g.fresh * (1 - 0.92 * smooth(0.35, 0.5, slope) * smooth(2, 9, m[WORLD_FIELDS.T]! - 273.15 - 0.0065 * h)); c[HEIGHT_CHANNELS.damp] = g.A > 0 ? smooth(6.5, 15, 0.35 * g.A + 0.65 * g.Aw - Math.log2(g.dx) - Math.log2(Math.max(slope, 0.03))) : 0.35;
        } else { h += fbm(p, 9000, 40, 0.8, Math.max(texel, 50), s + 100, 100) * smooth(0, -200, h); lost.v = 0; }
        stone = (0.16 * smooth(0.25, 0.7, slope) + 0.02 + 0.3 * sat(c[HEIGHT_CHANNELS.fresh]!) + talus * (0.35 + 0.65 * smooth(0.72, 0.6, slope))) * (1 - sat(3 * sand)) * (1 - sat(c[HEIGHT_CHANNELS.c]!)) * (1 - sat(c[HEIGHT_CHANNELS.ice]!));
        if (h > 0 && texel < 0.6) h += (1 - buried) * (1 - sat(c[HEIGHT_CHANNELS.c]!)) * (1 - sat(c[HEIGHT_CHANNELS.ice]!)) * (0.045 * noise(p[0] / 0.42, p[1] / 0.42, p[2] / 0.42, s + 861) * shown(0.42, texel) + 0.02 * noise(p[0] / 0.13, p[1] / 0.13, p[2] / 0.13, s + 862) * shown(0.13, texel) + 0.09 * noise(p[0] / 2.6, p[1] / 2.6, p[2] / 2.6, s + 863));
        c[HEIGHT_CHANNELS.a] = m[WORLD_FIELDS.T]!; c[HEIGHT_CHANNELS.b] = m[WORLD_FIELDS.rain]!; c[HEIGHT_CHANNELS.d] = smooth(0.02, 0.3, sand); break;
      }
      case 'mars': {
        const cap = m[WORLD_FIELDS.flood]!, sand = m[WORLD_FIELDS.sand]!, cut = m[WORLD_FIELDS.aux]!;
        h += g.h;
        if (this.links.length && rel > 0.05) h += 0.55 * evalValley(p, V, this.links, riverOf(w), G, rel * 0.16 * (1 - cut) + 0.8 * cut * smooth(1, 0.8, cut), 4, false, texel, c);
        h += (this.known ?? ridges(p, 12000, 260 * Math.max(rel, 0.03), 0.9, texel, s + 100, 40)) + fbm(p, 40, 0.5 * (0.35 + rel), 0.8, texel, s + 130, 0.01);
downwind(d, w.R, 1); let drift = 0, bare = 0, body = 0; const X = wind.x, Y = wind.y, erg = smooth(0.62, 0.86, sand); if (erg > 0) { sandSea(X, Y, 520, 0, texel, s + 140); h += erg * SAND.h; lost.v += erg * SAND.lost; }
        if (cap > 0) { const L = 260; h += cap * (L * 0.12 * Math.sin((h + 300 * noise(p[0] / 9e4, p[1] / 9e4, p[2] / 9e4, s + 61)) / L * 6.283)); }
        lost.v += lostCraterSlope(texel, g.n1, w.craters!) * (1 - cap);
        if (texel < 30) {
          const plainly = (1 - cap) * (1 - erg), slope2 = Math.min(1, rel * 2);
          { const y = smooth(0.7, 1.1, noise(p[0] / 5.5e4, p[1] / 5.5e4, p[2] / 5.5e4, s + 148)) * plainly * smooth(0.3, 0.1, rel); if (y > 0) { const v = shown(20, texel); yardangs(X, Y, 24, s + 149); h += v * y * hull.h; body = y * v * smooth(0.3, 2, hull.h); drift = Math.max(drift, 0.5 * y * hull.foot); } }
          const n1 = flat(X / 71, Y / 63, s + 151), n2 = flat(X / 19, Y / 15, s + 152), n3 = shown(4, texel) * flat(X / 4.7, Y / 4.1, s + 153);
          bare = Math.max(bare, plainly * (1 - body) * smooth(0.62, 0.8, 0.75 * n1 + 0.5 * n2 + 0.16 * n3)); drift = Math.max(drift * (1 - body), plainly * (1 - bare) * (1 - body) * smooth(0.5, 1.05, -0.45 * n1 + 0.7 * flat(X / 27, Y / 9.5, s + 154) + 0.2 * n3));
          if (bare > 0) {
            for (const [S, k] of [[1.5, 0], [0.42, 1]] as const) { const v = shown(S * 0.6, texel) * bare * (k ? smooth(0.1, 0.5, n2) : 1); if (v <= 0) continue; const j2 = 0.05 * flat(X / S * 0.8, Y / S * 0.8, s + 156 + k); cells2(X / S + j2, Y / (0.75 * S) - j2, s + 155 + k * 9); const id = cell2.id, u = (id & 255) / 255, e = smooth(0.006 * S, 0.006 * S + Math.max(0.016, 1.6 * texel), cell2.edge * 0.8 * S + S * (0.013 * shown(0.16 * S, texel) * flat(X / (0.16 * S), Y / (0.16 * S), s + 161) + 0.008 * shown(0.05 * S, texel) * flat(X / (0.05 * S), Y / (0.05 * S), s + 162) - 0.008)), gone = !k && u < 0.16 ? 0.25 : 1, z = S * (0.012 + 0.03 * u * u) * gone + 0.035 * S * ((((id >>> 8) & 255) / 255 - 0.5) * cell2.x + (((id >>> 16) & 255) / 255 - 0.5) * cell2.y); h += v * (z * e - 0.006 * S * (1 - e)); if (!k) bare *= mix(1, (0.25 + 0.75 * e) * (gone < 1 ? 0.35 : 1), shown(S * 0.6, texel)); else bare *= mix(1, 0.6 + 0.4 * e, v); }
            h += bare * (0.004 * flat(X / 0.16, Y / 0.16, s + 157) * shown(0.16, texel) + 0.05 * smooth(0.0, 0.5, bare)); }
          if (drift > 0) { h += 0.16 * drift; const Q = X + 1.2 * h + 0.6 * flat(X / 2.2, Y / 1.1, s + 158), v = shown(0.16, texel), v2 = shown(1.4, texel); if (v2 > 0) { const t = Q / 2.7 + 0.3 * flat(X / 9, Y / 4, s + 159), q = t - Math.floor(t); h += v2 * drift * 0.085 * (q < 0.66 ? smooth(0, 0.7, q) : smooth(1, 0.64, q)); } if (v > 0) { const t = Q / 0.17, q = t - Math.floor(t); h += v * drift * 0.008 * (q < 0.68 ? smooth(0, 0.72, q) : smooth(1, 0.66, q)); } }
          if (body > 0) { h += body * (0.32 * shown(3.4, texel) * flat(X / 15, Y / 1.7, s + 163) + 0.12 * shown(1.2, texel) * flat(X / 4.5, Y / 0.6, s + 164) + 0.03 * shown(0.4, texel) * flat(X / 0.5, Y / 0.3, s + 165)); bare = Math.max(bare, 0.75 * body); }
          let k = 0.075 * Math.exp(0.7 * n1 + 0.7 * n2 + 0.8 * n3 - 0.6); for (const q of this.craters) if (q.R < 900 && q.R > 1.5 && q.left > 0.12) { const r = len(sub(p, q.c)) / q.R; if (r < 2.6) k += 0.3 * q.left * smooth(0.55, 0.95, r) * Math.exp(-Math.max(0, r - 1) / 0.42) * Math.min(1, q.R / 12) * (0.35 + 0.65 * sat(0.6 + n3)); }
          k = (k + 0.1 * slope2 * smooth(0.2, 0.8, n2)) * (1 - 0.96 * drift) * (1 - 0.6 * bare) * plainly; stone = Math.min(1, k / COVER.mars!);
          if (texel < 0.05) { floorAt({ ...PEBBLES.mars!, cover: Math.min(0.6, 0.16 + 2.4 * k) }, X, Y, 0, 0, texel); const f = (1 - drift) * (1 - 0.8 * bare) * (1 - erg) * (1 - cap); h += f * FLOOR.h; c[HEIGHT_CHANNELS.c] = f * FLOOR.stone; } else c[HEIGHT_CHANNELS.c] = Math.min(0.6, 0.16 + 2.4 * k) * 0.8 * (1 - drift) * (1 - 0.8 * bare) * (1 - erg);
        } else stone = 0.1 * (1 - erg);
        c[HEIGHT_CHANNELS.tint] = bare; c[HEIGHT_CHANNELS.damp] = Math.max(drift, 0);
        c[HEIGHT_CHANNELS.a] = cap; c[HEIGHT_CHANNELS.b] = sat(g.fresh); c[HEIGHT_CHANNELS.d] = Math.max(erg, 0.3 * sand); c[HEIGHT_CHANNELS.e] = g.n1; break;
      }
      case 'moon': case 'rock': {
        const dark = surface?.dark ?? 0;
        if (surface) {
          h = surface.h;
          lost.v = surface.slope;
        } else {
          h += g.h + fbm(p, 900, 14, 0.92, texel, s + 100, 1);
          h += fbm(p, 1, 0.012, 0.75, texel, s + 130, 0.004);
        }
        if (w.kind === 'moon') { tracksAt(this.craters, p, texel); h += track.h + track.block; }
        if (heightAlone) break;
        lost.v += lostCraterSlope(texel, g.n1, w.craters!);
        stone = w.kind === 'rock' ? 0.64 : 0.07 + 0.9 * sat(g.rubble!); c[HEIGHT_CHANNELS.a] = dark; c[HEIGHT_CHANNELS.b] = sat(g.fresh);
        if (w.kind === 'moon') {
          const near = raysAt(this.halos, p, s, texel), far = sat(this.known ?? raysAt(this.rays, p, s, texel)), own = this.known === null ? bared.own : this.own;
          c[HEIGHT_CHANNELS.d] = far * own;
          c[HEIGHT_CHANNELS.b] = 1 - (1 - c[HEIGHT_CHANNELS.b]!) * (1 - near) * (1 - far * (1 - own));
        }
        c[HEIGHT_CHANNELS.tint] = surface?.rich ?? 0; c[HEIGHT_CHANNELS.e] = g.n1;
        if (w.kind === 'moon') { c[HEIGHT_CHANNELS.crystal] = sat(g.bared!); c[HEIGHT_CHANNELS.d] = Math.max(c[HEIGHT_CHANNELS.d]!, 0.1 * track.dug); c[HEIGHT_CHANNELS.c] = smooth(0, 0.5, track.block); }
        break;
      }
      case 'ice': {
        let chaos = m[WORLD_FIELDS.aux]!; if (chaos > 0 && chaos < 1) {
          cells(p[0] / 7600, p[1] / 7600, p[2] / 7600, s + 412); const whole = smooth(-0.12, 0.12, chaos - 0.15 - 0.7 * ((cell.id >>> 5) & 255) / 255); chaos = mix(chaos, whole, shown(7600 * 0.7, texel)); }
        h += g.h; let stain = 0.05 + 0.3 * m[WORLD_FIELDS.flood]!, band = 0;
        const slow = (l: number, k: number) => noise(p[0] / l, p[1] / l, p[2] / l, s + k);
        const bendA = slow(6e5, 440), bendB = slow(1.7e5, 441), bendC = slow(4.1e4, 442);
        for (let k = 0; k < 9; k++) {
          const l = [5200, 760, 3100, 1500, 430, 2300, 980, 4100, 620][k]!, r = shown(l * 0.45, texel); if (r <= 0) { lost.v += 0.0016; continue; }
          const N = RIDGE_AXES[k]!, x = (p[0] * N[0] + p[1] * N[1] + p[2] * N[2] + (46000 * bendA * Math.cos(k * 2.1) + 5000 * bendB * Math.cos(k * 1.3 + 1) + 1500 * bendC * Math.sin(k * 1.7))) / l, area = smooth(-0.5, 0.15, noise(p[0] / 9e4 + k * 3.1, p[1] / 9e4, p[2] / 9e4, s + 450 + k)); if (area <= 0) continue;
          const i = Math.floor(x); let v = 0, st = 0, cov = 0;
          for (let j = i - 1; j <= i + 1; j++) {
            const id = hash4(j, k, 3, s + 460); if ((id & 255) / 255 > 0.88) continue; const c = j + 0.5 + 0.5 * (((id >>> 8) & 255) / 255 - 0.5), wd = 0.1 + 0.2 * ((id >>> 16) & 255) / 255, t = Math.abs(x - c) / wd; if (t > 2.2) continue;
            const run = smooth(-0.55, -0.1, noise(p[0] / (22 * l) + j * 0.77, p[1] / (22 * l), p[2] / (22 * l), s + 470 + k)); if (run <= 0) continue;
            const H = 0.21 * wd * l * (0.6 + 0.8 * (id >>> 24) / 255); v += run * H * twin(t); cov = Math.max(cov, run * smooth(1.4, 0.7, t)); st = Math.max(st, run * smooth(1.7, 0.4, t) * ((id >>> 12) & 15) / 15);
          }
          h = mix(h, m[WORLD_FIELDS.h]! + 0.45 * (h - m[WORLD_FIELDS.h]!), cov * area * r) + v * area * r; stain = Math.max(stain * (1 - 0.35 * cov * area * r), 0.75 * st * area * r + 0.14 * area * (1 - r));
        }
        const wob = [1, 0.35, 0.12].map((q, i) => q * slow(3e5 * q, 400 + i));
        for (const a of this.arcs) {
          const x = p[0] - a.c[0], y = p[1] - a.c[1], z = p[2] - a.c[2], u = x * a.e[0] + y * a.e[1] + z * a.e[2];
          if (Math.abs(u) > a.half) continue;
          const taper = smooth(1, 0.85, Math.abs(u) / a.half), q = d[0] * a.pole[0] + d[1] * a.pole[1] + d[2] * a.pole[2], q0 = (a.c[0] * a.pole[0] + a.c[1] * a.pole[1] + a.c[2] * a.pole[2]) / w.R;
          const cusp = a.tint > 0.55 ? 5000 * Math.abs(Math.sin(u / 26000 + a.age * 6)) : 0, bend = (wob[0]! * 0.02 + wob[1]! * 0.02 + wob[2]! * 0.02) * Math.min(a.half, 3e5) + cusp;
          const off = Math.abs((q - q0) * w.R / Math.sqrt(Math.max(1 - q0 * q0, 0.05)) + bend), t = off / a.w; if (t > 7) continue;
          const v = shown(a.w * 2, texel) * taper, old = m[WORLD_FIELDS.h]!, over = v * smooth(1.5, 0.8, t);
          const along = 1 + 0.18 * noise(u / a.w * 0.7, t * 1.5, a.age * 9, s + 480) * shown(a.w * 0.8, texel);
          h = mix(h, old + 0.3 * (h - old), over) + v * a.H * twin(t * 0.95) * along;
          stain = Math.max(stain * (1 - over * 0.4), taper * Math.min(1, a.w * 3 / texel) * (0.55 + 0.45 * a.tint) * (0.75 * smooth(3.2, 0.9, t) + 0.25 * smooth(7, 2, t)) * (0.75 + 0.25 * slow(9000, 483))); band = Math.max(band * (1 - over), over * (a.tint < 0.25 ? 1 : 0));
        }
        if (chaos > 0) {
          let raft = 0, lift = 0; const edgeWob = 0.05 * slow(900, 414) * shown(900, texel);
          for (const [S, k, keep] of [[7600, 0, 0.42], [2900, 1, 0.3]] as const) {
            const v = shown(S * 0.7, texel); if (v <= 0 || raft > 0.5) continue; cells(p[0] / S + k * 7.3, p[1] / S, p[2] / S, s + 412 + k); const id = cell.id, e = cell.edge + edgeWob; if ((id & 255) / 255 > keep + 0.35 * smooth(0.9, 0.3, chaos)) continue;
            const on = smooth(0.045, 0.075, e) * v, cx2 = -dot(cell.toMiddle, new Rand(id).dir()); raft = on; lift = 45 + 95 * ((id >>> 8) & 255) / 255 + 0.02 * S * cx2 * (((id >>> 16) & 255) / 255) + (0.02 * S) * smooth(0.075, 0.04, e) * -0.5;
          }
          const mat = -70 + 0.75 * ridges(p, 1500, 55, 0.62, texel, s + 415, 4) + 40 * Math.max(0, slow(3800, 416)) * shown(3800, texel);
          const plain = h - m[WORLD_FIELDS.h]!; h = mix(h, m[WORLD_FIELDS.h]! + mix(mat, lift + plain, raft), chaos); stain = mix(stain, mix(0.8 + 0.12 * slow(2500, 417), stain, raft), chaos); if (raft === 0 && texel > 3000) lost.v += 0.03 * chaos;
        }
        h += ridges(p, 260, 2.2, 0.85, texel, s + 420, 2) * (1 - 0.7 * band) + fbm(p, 2, 0.016, 0.8, texel, s + 430, 0.01);
        lost.v += 0.004; stone = 0.24; c[HEIGHT_CHANNELS.a] = sat(stain * (0.82 + 0.18 * slow(4e4, 425))); c[HEIGHT_CHANNELS.b] = chaos; c[HEIGHT_CHANNELS.c] = band; break;
      }
      case 'lava': {
        const res = evalLava(p, m, rel, texel, s, h, c, melt => {
          const f = sector(d), X = faceU() * w.R, Y = faceV() * w.R; void f;
          plain(X, Y, texel, s + 185);
          const on = 1 - melt;
          lost.v += on * crust.lost;
          c[HEIGHT_CHANNELS.tint] = on * (crust.tone + 0.2 * crust.ropy - 0.15 * crust.block);
          c[HEIGHT_CHANNELS.damp] = on * crust.crack;
          return { dh: on * crust.h, stone: on * (crust.block + 0.3 * crust.slab + 0.012) };
        });
        h = res.h; stone = res.stone; break;
      }
      case 'ocean': c[HEIGHT_CHANNELS.a] = m[WORLD_FIELDS.T]!; c[HEIGHT_CHANNELS.b] = m[WORLD_FIELDS.rain]!; break;
    }
    if (this.bumps.length && stone > 0.02) {
      let top = 0, bank = 0, thrown = 0, spotted = 0, bare = 0; const tails = w.kind === 'mars' || w.kind === 'earth' && c[HEIGHT_CHANNELS.d]! > 0.1, ex = -d[1] / Math.hypot(d[0], d[1]), ey = d[0] / Math.hypot(d[0], d[1]);
      for (const b of this.bumps) {
        const dx = p[0] - b.p[0], dy = p[1] - b.p[1], dz = p[2] - b.p[2], q = dx * dx + dy * dy + dz * dz, R2 = b.r * 1.75;
        if (tails && b.r > 0.05 && q < 60 * b.r * b.r && stands(w.kind, b, stone)) {
          const a = (dx * ex + dy * ey) / b.r, l = Math.sqrt(Math.max(0, q / (b.r * b.r) - a * a)), L = 3 + 4.5 * ((b.id >>> 3) & 255) / 255; if (a > -0.3 && a < L) { const t = Math.max(0, a - 0.5) / (L - 0.5), v = Math.exp(-((l / (0.85 * (1 - 0.65 * t))) ** 2)) * (1 - t) ** 1.3 * smooth(-0.3, 0.7, a); bank = Math.max(bank, 0.5 * b.h * v); } else if (a <= -0.3 && a > -2.2) h -= 0.09 * b.h * Math.exp(-((l / 0.9) ** 2)) * smooth(-2.2, -1.3, a);
        }
        const great = b.thrown;
        // source: LROC NAC M139802338L, of 143 blocks at the foot of Menelaus that outshine the soil by 1.3 half do so by 1.5 and nine by 2: ESTIMATE that soil lies on up to half of their tops
        const clean = great ? 0.5 + 0.5 * ((b.id >>> 7) & 255) / 255 : 0;
        // source: OURS, a block too narrow to stand in a texel lights as much of it as it covers
        if (great && q < HOLDS * HOLDS * texel * texel) spotted += clean * (1 - shown(2 * b.r, texel)) * Math.min(1, b.r * b.r / (HOLDS * HOLDS * texel * texel));
        if (q > R2 * R2) continue;
        if (!great && !stands(w.kind, b, stone)) continue;
        const f = 1 / b.r, X = dx * f, Y = dy * f, Z = dz * f, r = new Rand(b.id), ax = r.dir(), lng = 0.55 + 0.4 * r.u(), k0 = X * ax[0] + Y * ax[1] + Z * ax[2], wob = shown(b.r * 1.1, texel) * 0.13 * noise(X * 1.6, Y * 1.6, Z * 1.6, b.id), t = Math.sqrt(Math.max(0, q * f * f + (1 / (lng * lng) - 1) * (q * f * f - k0 * k0))) * (1 + wob);
        if (t < 1.75) bank = Math.max(bank, 0.16 * b.h * smooth(1.75, 0.9, t)); if (t >= 1.02) continue; const far = great ? shown(2 * b.r, texel) : 1 - smooth(3.5, 6.5, 2 * b.r / texel); if (far <= 0) continue;
        const K = 11; let e = Math.exp(-K * Math.max(0, 1 - t ** 5) ** 0.45); const faces = 4 + (b.id & 3), worn = 0.7 + 0.25 * r.u();
        for (let i = 0; i < faces; i++) { const v = r.dir(), steep = 0.25 + 1.15 * r.u() ** 1.5; e += Math.exp(-K * (worn + 0.25 * r.u() + steep * (0.22 - (X * v[0] + Y * v[1] + Z * v[2])))); }
        const skin = 0.05 * noise(X * 3.1, Y * 3.1, Z * 3.1, b.id + 1) * shown(b.r * 0.6, texel) + 0.028 * noise(X * 7.3, Y * 7.3, Z * 7.3, b.id + 2) * shown(b.r * 0.27, texel) + 0.014 * noise(X * 17, Y * 17, Z * 17, b.id + 3) * shown(b.r * 0.12, texel);
        const z = far * b.h * (Math.max(0, -Math.log(e) / K) + skin * smooth(1.02, 0.8, t)); if (great) { if (z > thrown) { thrown = z; bare = clean; } } else if (z > top) top = z;
      }
      const on = shown(0.12, texel * 0.8); if (top > bank || bank > 0) { h += Math.max(top, bank) * on; const i = w.kind === 'earth' ? HEIGHT_CHANNELS.e : HEIGHT_CHANNELS.c; if (w.kind !== 'ice' && w.kind !== 'lava' && top > bank) c[i] = Math.max(c[i]!, smooth(0, 0.012, top - bank) * on); }
      if (spotted > 0) c[HEIGHT_CHANNELS.c] = Math.max(c[HEIGHT_CHANNELS.c]!, Math.min(1, spotted));
      if (thrown > 0) { h += thrown; c[HEIGHT_CHANNELS.c] = Math.max(c[HEIGHT_CHANNELS.c]!, bare * smooth(0, 0.5, thrown)); }
    }
    c[HEIGHT_CHANNELS.stone] = stone; c[HEIGHT_CHANNELS.slope] = Math.min(lost.v, 0.6); out.h = clamp(h, w.bottom, w.top);
  }
}

export function heightAt(w: World, d: Vector3, texel: number, out: Out = { h: 0, c: new Float64Array(CHANNELS) }): Out {
  const m = new Float64Array(FIELDS); prepare(w); macro(w, d, m); new Patch(w, d, texel, texel).at(d, m, out); return out;
}
