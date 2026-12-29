/** Places of living-places (cloud/living-places), which follow from their causes: climate, soil, water, age. Its wood, ground and points are in causes/; here are its records, its ground's colour (build.ts) and its sowing (carpet.ts). */
import { leafColour, season } from '../../engine/matter/pigment';
import { stackShore } from '../old/stacks';
import { TAU, type V3, mix, noise, sat, scale, smooth, unit } from '../kit';
import { SHEDS } from '../herbs/litter';
import '../old/more';
import { CAST_PLACES } from '../old/elsewhere';
import { PLACES as OLD } from '../old/more-places';
import { WANTS } from '../old/place';
import { traces, underTrees } from '../old/between';
import { Scene } from '../../alien/old/living-ground/kit';
import { type Placed, standpoint } from '../old/placed';
import { hash4 } from '../../photometric/body/land/noise';
import { litterMass } from './causes/cause';
import { country, earth, rockTone, type Country } from './causes/land';
import { clumps, even } from './causes/points';
import { wood, type Fallen, type Land, type Recipe } from './causes/stand';
import { type Borne, breathing, freed, onTrees } from './borne';
import { BANDS, litter, type Log, type Sprout } from './floor';
import { CROWNS_M, ownSpot, turnOf, type Grown, type Living } from './places';
import { type Spot, bell } from './site';
import { Stems, grownFor } from './wood';

/** The records themselves (`l-`): climate, water, soil and past, and who could reach the place. The hills far behind some of them were solved by planet-climate and are not there. */
/** `bog` is seen as in cinematic-light/shots.ts `moon-bog`: its land keeps its own axes, and the eye stands in the gap that the old photographer looked for (old/placed.ts `standpoint`, by its `open`), 1.3 m up. */
/** The land of a picture (src/ground/pictures) opens with that. */
const STACKS = 'l-stacks';
export const OF_CASTS: readonly string[] = [...Object.keys(CAST_PLACES).map(k => `l-${k}`), STACKS];
export const CAUSED: Readonly<Record<string, () => Placed>> = { mangrove: OLD.mangrove!, [STACKS]: stackShore, bog: () => { const { open: _, ...r } = OLD.bog!(); return { ...r, seen: { eye: [1.68616, 2.19929, 1.3175], look: [2.09234, 3.11158, 1.26516], fov: 60.3 } }; }, ...Object.fromEntries(Object.entries({ ...OLD, ...CAST_PLACES }).map(([k, f]) => [`l-${k}`, f])) };

const lerp = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;
/** Extra room before the first look for kinds that stand as high as it, m. */
const TALL: Readonly<Record<string, number>> = { meadow: 1.5, parsley: 1.6, thistle: 1.6, reed: 1.6, cattail: 1.6, loosestrife: 1.2, fireweed: 1.2, sorrel: 1.2, campion: 0.8, feathergrass: 0.7, bracken: 1.0, foxglove: 1.4, knapweed: 0.7, meadowsweet: 1.2, nettle: 1, heliconia: 1.2, ginger: 1.2, philodendron: 0.9, yarrow: 0.6, poppy: 0.6 };
/** Kinds that may be drawn fewer and wider: mats and grasses. A flower keeps its size and is only thinned. */
const MAT = new Set(['sward', 'fescue', 'meadow', 'lawn', 'moss', 'feather-moss', 'haircap', 'needles', 'reindeer-lichen', 'sphagnum', 'bilberry', 'heather', 'feathergrass', 'tussock', 'sedge', 'lichen', 'reed']);
const WET: Readonly<Record<string, number>> = { reed: 0.8, cattail: 0.6, 'water-lily': 1.6, iris: 0.12, sedge: 0.12, 'marsh-marigold': 0.08, horsetail: 0.35, samphire: 0.05 };
/** How well a kind does at a point, 0..1; the waterline is asked at the plant's own foot. */
function thrive(name: string, W: (typeof WANTS)[string], q: number, L: Land, p: Spot, x: number, y: number, light: number): number {
  if (L.water !== undefined) { const deep = L.water - p.z; if (name === 'water-lily' ? deep < 0.15 : deep > (WET[name] ?? -0.03)) return 0; }
  if (L.bank && !(name in WET) && L.bank(x, y) < 0.4 + 0.5 * U(Math.round(x * 97 + y * 31), 4)) return 0;
  const k = bell((p.wet - W.wet[0]) / W.wet[1]) * bell((light - W.light[0]) / W.light[1]) * bell((p.T - W.T[0]) / W.T[1]) * smooth(0, 0.2, p.soil) * smooth(1.7, 0.8, Math.hypot(p.gx, p.gy));
  if (k < 0.01) return 0;
  const n = noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, L.seed + 5) + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, L.seed + 6);
  return k * (0.10 + 0.90 * smooth(-0.25, 0.4, n));
}

export class CausedPlace implements Living {
  readonly herbs: readonly string[]; readonly sheds: readonly string[]; readonly autumn: number;
  private readonly land: Country; private readonly stems: Stems<Fallen>; private readonly big: Stems<Fallen>; private readonly soil: V3; private readonly mould: V3; private readonly mossy: V3 = [0.062, 0.088, 0.022]; private readonly mass: number; private readonly green: V3; private readonly o: Placed;
  constructor(r: Placed) {
    const c = r.ground.cause, recipe: Recipe = r.wood ?? { kinds: [] };
    this.land = country(r.ground); const [ex, ey] = r.eye, o: Placed = this.o = { ...r, eye: r.wood && r.open ? standpoint(r, this.land, wood(this.land, r.wood, ex - 60, ey - 60, ex + 60, ey + 60)) : r.eye };
    [this.stems, this.big] = [recipe, { ...recipe, young: 0 }].map((w, big) => new Stems<Fallen>((x0, y0, x1, y1) => wood(this.land, w, x0, y0, x1, y1), big ? 288 : undefined)) as [Stems<Fallen>, Stems<Fallen>];
    this.herbs = o.herbs; this.autumn = o.look?.autumn ?? 0; this.sheds = SHEDS.filter(t => recipe.kinds.some(k => k.name === t));
    this.soil = o.soil ?? earth(c); this.green = scale([...leafColour(season({ chl: 25, car: 9, ant: 0, brown: 0.05 }, Math.min(0.6, this.autumn), 0)).refl], 0.62); this.mould = lerp([0.115, 0.074, 0.042], [0.060, 0.042, 0.027], smooth(0.35, 0.75, c.wet)); this.mass = Math.min(1, litterMass(c) * (o.litter ?? 1));
  }
  /** Where on its maker's land this place's own middle lies: the old photographer's spot. */ get middle(): readonly [number, number] { return this.o.eye; }
  get view(): Living['view'] { const s = this.o.seen, own = this.o.eye; if (s) { const z = s.over ? this.land.high(s.eye[0], s.eye[1], 0.05) : 0, at = (p: V3): V3 => [p[0] - own[0], p[1] - own[1], p[2] + z]; return { eye: at(s.eye), look: at(s.look), fov: s.fov }; }
    const { eye, high, to, fov = 60 } = this.o, z = this.o.at ? this.o.at[2] : this.land.high(...eye, 0.1) + high, a = to[0] * Math.PI / 180, e = to[1] * Math.PI / 180; return { eye: [0, 0, z], look: [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), z + Math.sin(e)], fov }; }
  get sky(): Living['sky'] { return (this.o.view ?? {}) as Living['sky']; }
  private bed(x: number, y: number, sample: number): number { return this.land.high(x + this.o.eye[0], y + this.o.eye[1], sample); }
  base(x: number, y: number): number { return Math.max(this.bed(x, y, 0.5), this.land.water ?? -Infinity); }
  deep(x: number, y: number): number { return Math.max(0, (this.land.water ?? -Infinity) - this.bed(x, y, 0.5)); }
  ground(x: number, y: number, sample: number): { z: number; sent: V3 } {
    // The `colour` of living-places/build.ts, step by step; `sample` is its `fp`. It showed the mean of what grows from a distance on, here it comes with the width of the texel.
    const P = this.o, L = this.land, c = L.cause, X = x + P.eye[0], Y = y + P.eye[1], z0 = L.high(X, Y, sample), path = P.path?.(X, Y) ?? 0, z = z0 - (path && sample < 0.5 ? 0.035 * path : 0);
    const n = noise(X / 2.3, Y / 2.3, 1, 9) * (sample < 1.2 ? 1 : 0) + noise(X / 11, Y / 11, 1, 10) * (sample < 6 ? 1 : 0) + noise(X / 75, Y / 75, 1, 11), d = noise(X / 0.33, Y / 0.33, 2, 12) * smooth(0.16, 0.08, sample);
    const e = Math.max(0.4, sample), sl = Math.hypot(L.high(X + e, Y, sample) - L.high(X - e, Y, sample), L.high(X, Y + e, sample) - L.high(X, Y - e, sample)) / (2 * e), under = sat(1.3 - 1.5 * this.stems.light(X, Y)) * this.mass;
    let v = scale(this.soil, 1 + 0.16 * n + 0.10 * d);
    v = lerp(v, scale(this.mould, 1 + 0.25 * d), under);
    v = lerp(v, this.mossy, 0.6 * smooth(0.55, 0.85, c.wet) * smooth(-0.1, 0.6, n * 0.5 + 0.35 * d + 0.4 * (c.wet - 0.5)) * smooth(18, 6, c.T));
    if (P.moss) v = lerp(v, scale(this.mossy, 0.85 + 0.25 * d + 0.15 * n), P.moss * smooth(-1.1, 0.1, 0.6 * n + 0.6 * d + 2 * (P.moss - 0.5)) * (1 - path));
    v = lerp(v, scale(this.soil, 1.25), path * 0.8);
    v = lerp(v, scale(this.green, 1 + 0.2 * n), 0.8 * smooth(...CROWNS_M, sample) * smooth(0.12, 0.4, c.wet) * smooth(1.2, 0.7, sl) * (P.herbs.length && z > (L.water ?? -Infinity) ? 1 : 0));
    const w = L.water !== undefined ? smooth(0.5, 0.0, z - L.water) : L.bank ? smooth(3, 0, L.bank(X, Y)) : 0;
    v = scale(v, 1 - 0.45 * w);
    if (P.turf) v = lerp(v, scale(P.turfTone ?? scale(this.green, 0.62), 1 + 0.16 * n + 0.16 * d), P.turf * smooth(-1.6, 0.2, n * 0.7 + 0.5 * d + 2.2 * (P.turf - 0.5)) * smooth(1.0, 0.75, sl) * (1 - under) * (1 - path) * (1 - w));
    const rock = smooth(0.84, 1.0, sl + 0.10 * n + 0.10 * d);
    if (rock > 0 && P.rock !== null) v = lerp(v, rockTone(X, Y, z, sample, P.rock), rock);
    if (P.tint) v = P.tint(X, Y, z, sl, v, sample);
    // Rain and snow of the old picture, on ground (draw/main.rs, weather and the end of dress). Its puddles are not here.
    const { wet = 0, snow = 0 } = (P.view ?? {}) as { wet?: number; snow?: number };
    if (wet) v = scale(v, 1 - wet * (0.52 - 0.35 * (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2])));
    if (snow) v = lerp(v, [0.84, 0.86, 0.885], smooth(0.92 - 0.75 * snow, 1.08 - 0.75 * snow, 1 / Math.hypot(1, sl) + 0.22 * noise(X * 3, Y * 3, 0, 1) * smooth(0.3, 0.1, sample) + 0.6));
    return { z, sent: v };
  }
  *trees(x0: number, y0: number, x1: number, y1: number, large = false): Iterable<Grown> {
    const [a, b] = this.o.eye;
    for (const s of (large ? this.big : this.stems).in(x0 + a, y0 + b, x1 + a, y1 + b)) {
      const r = Math.hypot(s.x - a, s.y - b);
      if ((this.o.keep?.(s) ?? true) && r > (s.bush ? 0.5 + s.R * 0.8 : s.S.D * s.age * 0.6 + (s.age < 0.3 ? 0.9 + s.R * 0.4 : 0.6))) yield { x: s.x - a, y: s.y - b, z: s.z - 0.05, stem: s, look: turnOf(this.o.looks?.(s) ?? this.o.look), ...grownFor(s, this.o.browse, ownSpot(s, r)) };
    }
  }
  *plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    const { eye: [a, b], much, more, clear } = this.o, name = this.herbs[q]!, W = this.o.wants?.[name] ?? WANTS[name]!, wide = (W.s ?? 1) * (this.o.size?.[name] ?? 1), L = this.land, dens = W.n * (more ?? 1) * (much?.[name] ?? 1), few = dens < 1.5, f = BANDS[band]!.thin, fat = few || f === 1 || !MAT.has(name) ? 1 : f === 2 ? 1.42 : 1.9, box = [x0 + a, y0 + b, x1 + a, y1 + b] as const;
    // Sparse kinds in families round a mother, the same in every band; dense ones by even chance under the patch pattern.
    for (const t of few ? clumps(L.seed + 40, 600 + q * 3, dens * 1.5, 4.5, Math.max(0.25, W.patch * 0.14), ...box) : even(L.seed + 41, 600 + q * 3 + f, dens / (fat * fat) * 1.25, ...box)) {
      if (Math.hypot(t.x - a, t.y - b) < (clear ?? 0.5) * (W.n > 15 ? 0.7 : 1) + (TALL[name] ?? 0)) continue;
      const p = L.at(t.x, t.y), k = thrive(name, W, q, L, p, t.x, t.y, this.stems.light(t.x, t.y));
      if (U(t.id, 1) > k * amount * (1 - 0.93 * (this.o.path?.(t.x, t.y) ?? 0))) continue;
      yield { x: t.x - a, y: t.y - b, z: (name === 'water-lily' ? L.water! : p.z) - 0.004, up: unit([-p.gx * 0.45, -p.gy * 0.45, 1]), turn: TAU * U(t.id, 5), size: fat * wide * Math.exp(0.28 * (Math.sqrt(-2 * Math.log(1 - U(t.id, 2))) * Math.cos(TAU * U(t.id, 3)))) * (0.62 + 0.38 * smooth(0.05, 0.5, k)), form: t.id & 3, own: U(t.id, 4) };
    }
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> {
    const [a, b] = this.o.eye;
    if (!fine) { yield* onTrees(this.trees(x0, y0, x1, y1)); if (this.o.stones) for (const s of freed(this.land, this.o.stones, x0 + a, y0 + b, x1 + a, y1 + b)) yield { ...s, at: [s.at[0] - a, s.at[1] - b, s.at[2]] }; }
    else if (this.o.extra && this.land.cause.salt && this.land.cause.T > 20) for (const s of breathing(this.land, x0 + a, y0 + b, x1 + a, y1 + b)) yield { ...s, at: [s.at[0] - a, s.at[1] - b, s.at[2]] };
  }
  get foot(): readonly [number, number] { return this.o.eye; }
  open(x: number, y: number): number { return this.stems.light(x + this.o.eye[0], y + this.o.eye[1]); }
  /** What the old maker laid by hand between the plants, all round the eye and on the land's own axes: sticks, roots and trunks under the trees, the marks of animals, and what a record adds (living-places/build.ts `build`). Leaves are not in it: `litter` has them. */
  between(): Scene {
    const sc = new Scene(), { o, land } = this, [ex, ey] = o.eye, eye: V3 = [ex, ey, land.high(ex, ey, 0.1) + o.high], r = (o.trees ?? 220) + 34, W = o.wood ? wood(land, o.wood, ex - r, ey - r, ex + r, ey + r) : null, lie = { eye, dir: o.to[0] * Math.PI / 180, half: Math.PI, look: o.look ?? {} };
    if (W && o.high < 30) underTrees(sc, land, W, { ...lie, leaves: 0 });
    if (o.high < 30) traces(sc, land, W, { ...lie, ...o.path && { path: o.path }, ...o.traces });
    o.extra?.(sc, land, W, eye);
    return sc;
  }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> { const [a, b] = this.o.eye; for (const s of litter(this.land, this.stems, this.sheds.length ? this.o.litter ?? 1 : 0, x0 + a, y0 + b, x1 + a, y1 + b)) { s.x -= a; s.y -= b; yield s; } }
  *logs(x0: number, y0: number, x1: number, y1: number): Iterable<Log> {
    const [a, b] = this.o.eye;
    for (const s of this.stems.fallen(x0 + a, y0 + b, x1 + a, y1 + b)) if (Math.hypot(s.x - a, s.y - b) > 0.5 * s.L + 0.5) yield { x: s.x - a, y: s.y - b, z: s.z, turn: s.turn, species: s.S.name, log: { r: Math.round(1000 * s.r) / 1000, L: Math.round(100 * s.L) / 100, ground: [-0.5, -0.25, 0, 0.25, 0.5].map(t => Math.round(1000 * (this.land.high(s.x + Math.cos(s.turn) * s.L * t, s.y + Math.sin(s.turn) * s.L * t, 0.5) - s.z)) / 1000), id: s.id } };
  }
}
