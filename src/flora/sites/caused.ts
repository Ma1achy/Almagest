/** Places of living-places (cloud/living-places), which follow from their causes: climate, soil, water, age. Its wood, ground and points are in causes/; here are its records, its ground's colour (build.ts) and its sowing (carpet.ts). */
import { leafColour, season } from '../../engine/matter/pigment';
import { TAU, type V3, mix, noise, sat, scale, smooth, unit } from '../kit';
import { SHEDS } from '../herbs/litter';
import { WANTS } from '../herbs/wants';
import { hash4 } from '../../photometric/body/land/noise';
import { litterMass } from './causes/cause';
import { country, earth, type Country, type Ground } from './causes/land';
import { clumps, even } from './causes/points';
import { wood, type Fallen, type Land, type Recipe } from './causes/stand';
import { type Borne, breathing, onTrees } from './borne';
import { BANDS, litter, type Log, type Sprout } from './floor';
import { CROWNS_M, ownSpot, type Grown, type Living } from './places';
import { type Spot, bell } from './site';
import { Stems, grownFor } from './wood';

interface CausedRecord { /** Breathing roots stand in its mud. */ pegs?: true; ground: Ground; wood: Recipe; herbs: readonly string[]; much?: Readonly<Record<string, number>>; more?: number; eye: readonly [number, number]; high: number; to: readonly [number, number]; fov: number; soil?: V3; litter?: number; clear?: number; autumn?: number }
/** A winding water: metres from its line, dry side positive. x runs along it. */
const river = (seed: number, half: number, swing = 14, turn = 0) => (x: number, y: number): number => { const c = Math.cos(turn), s = Math.sin(turn), u = x * c + y * s, v = y * c - x * s, m = swing * 0.6 * (noise(u / (swing * 4.5), 1, 1, seed) + 0.3 * noise(u / (swing * 1.6), 2, 1, seed)), w = half * (1 + 0.18 * noise(u / 30, 5, 2, seed)); return Math.abs(v - m) - w + 0.35 * noise(x / 4, y / 4, 3, seed) + 0.12 * noise(x / 1.1, y / 1.1, 4, seed); };
export const CAUSED = {
  // more.ts `mangrove`.
  mangrove: (): CausedRecord => {
    const creek = river(83, 4.5, 11, 1.25);
    return { ground: { cause: { T: 26, swing: 3, wet: 1, soil: 0.95, age: 70, salt: 0.6, to: 80 }, seed: 83, swell: 0.12, hummock: 0.05, water: 0, shape: (x, y) => { const d = creek(x, y); return d < 0 ? -0.5 - 1.0 * (1 - Math.exp(d / 2)) : -0.5 + 0.62 * (1 - Math.exp(-d / 5)) + 0.10 * noise(x / 6, y / 6, 2, 84); } },
      wood: { kinds: [{ name: 'mangrove', share: 1 }], young: 1500, kids: 8, where: (x, y) => smooth(0.4, 2.5, creek(x, y)) }, herbs: ['samphire', 'seedling'], much: { seedling: 1.5 }, eye: [1, -6], high: 1.5, to: [72, 3], fov: 64, soil: [0.075, 0.060, 0.045], litter: 0.25, pegs: true };
  },
  // more.ts `bog`, seen as in cinematic-light/shots.ts `moon-bog`: rain that the ground never lets go, moss grown metres deep, pools, cotton grass.
  bog: (): CausedRecord => {
    const pool = (x: number, y: number) => 1.6 * (noise(x / 7.5, y / 7.5, 1, 92) + 0.45 * noise(x / 3.1, y / 3.1, 2, 92) - 0.33) * -4;
    return { ground: { cause: { T: 5, swing: 13, wet: 0.86, soil: 0.95, age: 300, to: 60 }, seed: 92, swell: 0.12, hummock: 0.20, water: -0.16, shape: (x, y) => { const d = pool(x, y); return d < 0 ? -0.18 - 0.8 * (1 - Math.exp(d / 1.2)) : 0.14 * (1 - Math.exp(-d / 1.1)) - 0.12; } },
      wood: { kinds: [{ name: 'bog-spruce', share: 0.8 }, { name: 'birch', share: 0.2 }], bushes: [{ name: 'dwarf-birch', share: 1 }], young: 260, brush: 500, where: (x, y) => 0.16 + 0.6 * smooth(50, 170, Math.hypot(x, y)) },
      herbs: ['sphagnum', 'cottongrass', 'sundew', 'cloudberry', 'heather', 'haircap', 'sedge', 'reindeer-lichen', 'pitcher-plant'], much: { sphagnum: 3.4, cottongrass: 2.2, sundew: 2, heather: 1.6, haircap: 1.6, sedge: 2.4, cloudberry: 1, 'pitcher-plant': 0.3 },
      eye: [0, 0], high: 1.3, to: [66, -3], fov: 60.3, soil: [0.040, 0.027, 0.018] };
  },
} satisfies Record<string, () => CausedRecord>;

const lerp = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;
/** Extra room before the first look for kinds that stand as high as it, m. */
const TALL: Readonly<Record<string, number>> = { meadow: 1.5, parsley: 1.6, thistle: 1.6, reed: 1.6, cattail: 1.6, loosestrife: 1.2, fireweed: 1.2, sorrel: 1.2, campion: 0.8, feathergrass: 0.7, bracken: 1.0, foxglove: 1.4, knapweed: 0.7, meadowsweet: 1.2, nettle: 1, heliconia: 1.2, ginger: 1.2, philodendron: 0.9, yarrow: 0.6, poppy: 0.6 };
/** Kinds that may be drawn fewer and wider: mats and grasses. A flower keeps its size and is only thinned. */
const MAT = new Set(['sward', 'fescue', 'meadow', 'lawn', 'moss', 'feather-moss', 'haircap', 'needles', 'reindeer-lichen', 'sphagnum', 'bilberry', 'heather', 'feathergrass', 'tussock', 'sedge', 'lichen', 'reed']);
const WET: Readonly<Record<string, number>> = { reed: 0.8, cattail: 0.6, 'water-lily': 1.6, iris: 0.12, sedge: 0.12, 'marsh-marigold': 0.08, horsetail: 0.35, samphire: 0.05 };
/** How well a kind does at a point, 0..1; the waterline is asked at the plant's own foot. */
function thrive(name: string, q: number, L: Land, p: Spot, x: number, y: number, light: number): number {
  const W = WANTS[name]!;
  if (L.water !== undefined) { const deep = L.water - p.z; if (name === 'water-lily' ? deep < 0.15 : deep > (WET[name] ?? -0.03)) return 0; }
  if (L.bank && !(name in WET) && L.bank(x, y) < 0.4 + 0.5 * U(Math.round(x * 97 + y * 31), 4)) return 0;
  const k = bell((p.wet - W.wet[0]) / W.wet[1]) * bell((light - W.light[0]) / W.light[1]) * bell((p.T - W.T[0]) / W.T[1]) * smooth(0, 0.2, p.soil) * smooth(1.7, 0.8, Math.hypot(p.gx, p.gy));
  if (k < 0.01) return 0;
  const n = noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, L.seed + 5) + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, L.seed + 6);
  return k * (0.10 + 0.90 * smooth(-0.25, 0.4, n));
}

export class CausedPlace implements Living {
  readonly herbs: readonly string[]; readonly sheds: readonly string[]; readonly autumn: number;
  private readonly land: Country; private readonly stems: Stems<Fallen>; private readonly big: Stems<Fallen>; private readonly soil: V3; private readonly mould: V3; private readonly mossy: V3 = [0.062, 0.088, 0.022]; private readonly mass: number; private readonly o: CausedRecord;
  constructor(id: keyof typeof CAUSED) {
    const o: CausedRecord = this.o = CAUSED[id](), c = o.ground.cause;
    this.land = country(o.ground); [this.stems, this.big] = [o.wood, { ...o.wood, young: 0 }].map((w, big) => new Stems<Fallen>((x0, y0, x1, y1) => wood(this.land, w, x0, y0, x1, y1), big ? 288 : undefined)) as [Stems<Fallen>, Stems<Fallen>];
    this.herbs = o.herbs; this.autumn = o.autumn ?? 0; this.sheds = SHEDS.filter(t => o.wood.kinds.some(k => k.name === t));
    this.soil = o.soil ?? earth(c); this.mould = lerp([0.115, 0.074, 0.042], [0.060, 0.042, 0.027], smooth(0.35, 0.75, c.wet)); this.mass = Math.min(1, litterMass(c) * (o.litter ?? 1));
  }
  get view(): Living['view'] { const { eye, high, to, fov } = this.o, z = this.land.high(...eye, 0.1) + high, a = to[0] * Math.PI / 180, e = to[1] * Math.PI / 180; return { eye: [0, 0, z], look: [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), z + Math.sin(e)], fov }; }
  private bed(x: number, y: number, sample: number): number { return this.land.high(x + this.o.eye[0], y + this.o.eye[1], sample); }
  base(x: number, y: number): number { return Math.max(this.bed(x, y, 0.5), this.land.water ?? -Infinity); }
  deep(x: number, y: number): number { return Math.max(0, (this.land.water ?? -Infinity) - this.bed(x, y, 0.5)); }
  ground(x: number, y: number, sample: number): { z: number; sent: V3 } {
    const X = x + this.o.eye[0], Y = y + this.o.eye[1], z = this.land.high(X, Y, sample), c = this.land.cause, n = noise(X / 2.3, Y / 2.3, 1, 9) * (sample < 1.2 ? 1 : 0) + noise(X / 11, Y / 11, 1, 10) * (sample < 6 ? 1 : 0) + noise(X / 75, Y / 75, 1, 11), d = noise(X / 0.33, Y / 0.33, 2, 12) * smooth(0.16, 0.08, sample);
    // Earth, leaf mould under crowns, moss where dark and damp; darker by the water.
    let v = scale(this.soil, 1 + 0.16 * n + 0.10 * d);
    v = lerp(v, scale(this.mould, 1 + 0.25 * d), sat(1.3 - 1.5 * this.stems.light(X, Y)) * this.mass);
    v = lerp(v, this.mossy, 0.6 * smooth(0.55, 0.85, c.wet) * smooth(-0.1, 0.6, n * 0.5 + 0.35 * d + 0.4 * (c.wet - 0.5)) * smooth(18, 6, c.T));
    const w = this.land.water !== undefined ? smooth(0.5, 0.0, z - this.land.water) : this.land.bank ? smooth(3, 0, this.land.bank(X, Y)) : 0, green = scale([...leafColour(season({ chl: 25, car: 9, ant: 0, brown: 0.05 }, Math.min(0.6, this.autumn), 0)).refl], 0.62);
    // Seen from where no single plant is drawn, the ground has their mean colour.
    v = lerp(v, scale(green, 1 + 0.2 * n), 0.8 * smooth(...CROWNS_M, sample) * smooth(0.12, 0.4, c.wet) * (z > (this.land.water ?? -Infinity) ? 1 : 0));
    return { z, sent: scale(v, 1 - 0.45 * w) };
  }
  *trees(x0: number, y0: number, x1: number, y1: number, large = false): Iterable<Grown> {
    const [a, b] = this.o.eye;
    for (const s of (large ? this.big : this.stems).in(x0 + a, y0 + b, x1 + a, y1 + b)) {
      const r = Math.hypot(s.x - a, s.y - b);
      if (r > (s.bush ? 0.5 + s.R * 0.8 : s.S.D * s.age * 0.6 + (s.age < 0.3 ? 0.9 + s.R * 0.4 : 0.6))) yield { x: s.x - a, y: s.y - b, z: s.z - 0.05, stem: s, ...grownFor(s, undefined, ownSpot(s, r)) };
    }
  }
  *plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    const { eye: [a, b], much, more, clear } = this.o, name = this.herbs[q]!, W = WANTS[name]!, L = this.land, dens = W.n * (more ?? 1) * (much?.[name] ?? 1), few = dens < 1.5, f = BANDS[band]!.thin, fat = few || f === 1 || !MAT.has(name) ? 1 : f === 2 ? 1.42 : 1.9, box = [x0 + a, y0 + b, x1 + a, y1 + b] as const;
    // Sparse kinds in families round a mother, the same in every band; dense ones by even chance under the patch pattern.
    for (const t of few ? clumps(L.seed + 40, 600 + q * 3, dens * 1.5, 4.5, Math.max(0.25, W.patch * 0.14), ...box) : even(L.seed + 41, 600 + q * 3 + f, dens / (fat * fat) * 1.25, ...box)) {
      if (Math.hypot(t.x - a, t.y - b) < (clear ?? 0.5) * (W.n > 15 ? 0.7 : 1) + (TALL[name] ?? 0)) continue;
      const p = L.at(t.x, t.y), k = thrive(name, q, L, p, t.x, t.y, this.stems.light(t.x, t.y));
      if (U(t.id, 1) > k * amount) continue;
      yield { x: t.x - a, y: t.y - b, z: (name === 'water-lily' ? L.water! : p.z) - 0.004, up: unit([-p.gx * 0.45, -p.gy * 0.45, 1]), turn: TAU * U(t.id, 5), size: fat * (W.s ?? 1) * Math.exp(0.28 * (Math.sqrt(-2 * Math.log(1 - U(t.id, 2))) * Math.cos(TAU * U(t.id, 3)))) * (0.62 + 0.38 * smooth(0.05, 0.5, k)), form: t.id & 3, own: U(t.id, 4) };
    }
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> {
    const [a, b] = this.o.eye;
    if (!fine) yield* onTrees(this.trees(x0, y0, x1, y1));
    else if (this.o.pegs) for (const s of breathing(this.land, x0 + a, y0 + b, x1 + a, y1 + b)) yield { ...s, at: [s.at[0] - a, s.at[1] - b, s.at[2]] };
  }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> { const [a, b] = this.o.eye; for (const s of litter(this.land, this.stems, this.sheds.length ? this.o.litter ?? 1 : 0, x0 + a, y0 + b, x1 + a, y1 + b)) { s.x -= a; s.y -= b; yield s; } }
  *logs(x0: number, y0: number, x1: number, y1: number): Iterable<Log> {
    const [a, b] = this.o.eye;
    for (const s of this.stems.fallen(x0 + a, y0 + b, x1 + a, y1 + b)) if (Math.hypot(s.x - a, s.y - b) > 0.5 * s.L + 0.5) yield { x: s.x - a, y: s.y - b, z: s.z, turn: s.turn, species: s.S.name, log: { r: Math.round(1000 * s.r) / 1000, L: Math.round(100 * s.L) / 100, ground: [-0.5, -0.25, 0, 0.25, 0.5].map(t => Math.round(1000 * (this.land.high(s.x + Math.cos(s.turn) * s.L * t, s.y + Math.sin(s.turn) * s.L * t, 0.5) - s.z)) / 1000), id: s.id } };
  }
}
