/**
 * What grows on a world that nobody drew: the woods and plants of living-places (caused.ts), whose causes are asked of the planet's own maps (kinds/planet/living/ground/causes.ts) and not of a record.
 * Who is there follows from needs alone: trees from their niches (makers/flora/growth/species.ts), small plants from their wants (makers/flora/places/place.ts). No place and no biome is named.
 *
 * The maker of woods takes one cause for a whole wood. So the causes are cut into steps, each with a company of its own that is the same all over the world, and where one step goes over into the
 * next both stand mixed, by their share of the ground. Points of a company lie on the lattice of the world (makers/flora/sites/causes/points.ts): any two who ask for the same ground get the same trees.
 */
import { byName, childOf, draw } from '../../../core/chain';
import { stream } from '../../../core/stream';
import { claim, groundOf, landOf, type Land as AlienLand } from '../../alien/wild/claim';
import { inTheWay } from '../../alien/wild/stand';
import { faceOf } from '../../../core/math/cube';
import { hash4 } from '../../land/noise';
import { Causes, causeOf, fireOf, type Here } from '../../../kinds/planet/living/ground/causes';
import { keyOf, type Living as Planet } from '../../../kinds/planet/living/ground/relief';
import { PLANT } from '../../../kinds/herb/plants';
import { TAU, type V3, mix, noise, sat, scale, smooth, unit } from '../kit';
import { meanOf } from '../herbs/carpet';
import { SHEDS } from '../herbs/litter';
import { APART, SALT } from '../herbs/wants';
import '../growth/flora';
import '../forest/more-places';
import { BUSHES, SPECIES } from '../growth/species';
import { WANTS } from '../places/place';
import type { Species } from '../growth/grow';
import { INVENTED, TREES } from '../trees/all';
import { homeOf, isWild, kindsNear, type Home } from '../trees/wild';
import { type Borne, breathing, freed, freeing, onTrees, readyOnTree } from './borne';
import { type Cause, closure, litterMass } from './causes/cause';
import { type Country, earth, rockTone } from './causes/land';
import { clumps, even, type Wanted } from './causes/points';
import { type Fallen, type Kind, type Recipe, wood } from './causes/stand';
import { BANDS, litter, type Log, type Sprout } from './wood/floor';
import type { Grown, Living } from './places';
import { type Site, type Spot, bell } from './site';
import { Stems, type Stem, grownFor } from './wood';
import { atOnce } from '../../../makers/galaxy/slices';

const lerp = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;

/* ---- Who could be there ---- */
/** Trees of other places' own making: burnt, laden with snow, of a red or a heavy world; and two that are known ones once more, for a place of their own. */
const NOT_WILD = /^(dusk|heavy|charred|laden|first|young)-|^(date|oak-of-the-north)$|:/;
const wild = (all: Readonly<Record<string, Species>>) => Object.values(all).filter(S => !INVENTED.has(S.name) && !NOT_WILD.test(S.name)).sort((a, b) => a.name < b.name ? -1 : 1);
const TALL_ONES = wild(SPECIES), LOW_ONES = wild(BUSHES);
const suits = (S: Species, T: number, wet: number) => bell((T - S.niche.T) / S.niche.dT) * bell((wet - S.niche.wet) / S.niche.dw);
/** Small plants of the ground. Not those that live on trees or under water, crops, and what came with a place of its own. */
const ELSEWHERE = new Set([...APART, 'sunflower', 'bracket', 'lichen']), SMALL = Object.keys(WANTS).filter(k => k in PLANT && !k.includes(':') && !ELSEWHERE.has(k) || k === 'twigs').sort();
export const HERBS: readonly string[] = SMALL;
/** Deepest water a plant of the bank stands in, m; others stay this far over it. As caused.ts has it. */
const WADES: Readonly<Record<string, number>> = { reed: 0.8, cattail: 0.6, 'water-lily': 1.6, iris: 0.12, sedge: 0.12, 'marsh-marigold': 0.08, horsetail: 0.35, samphire: 0.05 };
/** Mats, which may be drawn fewer and wider from afar. */
const MAT = new Set(['sward', 'fescue', 'meadow', 'lawn', 'moss', 'feather-moss', 'haircap', 'reindeer-lichen', 'sphagnum', 'bilberry', 'heather', 'feathergrass', 'tussock', 'sedge', 'reed']);

/* ---- Companies of trees ---- */
/** Steps of the causes: K of the growing season's warmth, wetness, and years since the wood was felled. Steps of the season's half-width that every company has. */
const STEP_K = 4, STEP_WET = 0.14, SWING = 14;
export const AGES_OF_WOOD = [28, 95, 300] as const;
/** What a company is known by: its steps, and which of eight floras its part of the world has: which kinds ever got there. */
export interface Step { warm: number; wet: number; age: number; flora: number }
const nameOf = (s: Step) => `${s.warm},${s.wet},${s.age},${s.flora}`;
export const causeFor = (s: Step): Cause => { const T = s.warm * STEP_K - 0.32 * SWING, wet = Math.min(1, s.wet * STEP_WET), fire = fireOf(T, wet); return { T, swing: SWING, wet, soil: 0.85, age: AGES_OF_WOOD[s.age]!, graze: 0.25, ...fire && { fire } }; };
const companies = new Map<string, Recipe>();
/** How much a world is like the Earth to its plants, 0 to 1: so far the known kinds may be among its own. */
export const kinOf = (h: Home): number => smooth(0.35, 0.1, Math.abs(h.g - 1)) * smooth(1600, 700, Math.abs(h.star - 5800)) * smooth(0.25, 0.6, h.light);
/** Who stands together under a cause: by how well it suits each, the shade of an old wood and the light of a young one, and what flora there is. */
export function companyOf(s: Step, home?: Home): Recipe {
  const k = `${nameOf(s)}${home ? JSON.stringify(home) : ''}`, had = companies.get(k); if (had) return had;
  const c = causeFor(s), here = (S: Species) => 0.03 + 0.97 * smooth(0.4, 0.65, draw(byName(s.flora, 'species', S.name), 'flora.reached')), old = [0, 0.5, 1][s.age]!;
  const pick = (all: readonly Species[], weigh: (S: Species) => number, most: number, least: number): Kind[] => { const w = all.map(S => ({ name: S.name, share: weigh(S) })).sort((a, b) => b.share - a.share || (a.name < b.name ? -1 : 1)), top = w[0]?.share ?? 0; return top < least ? [] : w.filter(x => x.share > 0.25 * top).slice(0, most).map(x => ({ name: x.name, share: (x.share / top) ** 1.6 })); };
  // Salt is asked of the place, not of the step: who wants it is looked for beside the sea (`where`).
  // A world with a past has lineages of its own in every climate; the known kinds are among them as far as it is like the Earth.
  const kin = home ? 0.55 * kinOf(home) : 1, own = (layer: number) => home ? kindsNear(home, c.T, c.wet, layer).map(n => TREES[n]!) : [], own2 = [...own(0), ...own(1)], ours = new Set(own2), much = (S: Species) => ours.has(S) ? here(S) : kin * here(S);
  const fresh = [...own2, ...kin > 0.02 ? TALL_ONES : []].filter(S => !(S.niche as { salt?: boolean }).salt), r: Recipe = {
    kinds: pick(fresh, S => suits(S, c.T, c.wet) * much(S) * mix(1.15 - S.niche.shade, 0.35 + 0.65 * S.niche.shade, old), 6, 0.02),
    first: pick(fresh, S => suits(S, c.T, c.wet) * much(S) * smooth(0.35, 0.05, S.niche.shade), 2, 0.05), bushes: pick([...own(2), ...kin > 0.02 ? LOW_ONES : []], S => suits(S, c.T, c.wet) * (isWild(S.name) ? 1 : kin) * here(S), 4, 0.02),
    young: 60 + 420 * closure(c),
    // Where trees cannot close over the ground, low wood has it: scrub of the cold and of the dry.
    brush: mix(300, c.T < 2 ? 3400 : 700, smooth(0.45, 0.05, closure(c))) * smooth(0.03, 0.1, c.wet),
  };
  companies.set(k, r); return r;
}
const between = (v: number): [number, number] => { const i = Math.floor(v); return [i, smooth(0.34, 0.66, v - i)]; };

/** How much of its places a kind holds beside one that does as well as `best`; none where it does not do a seventh as well. */
const won = (k: number, best: number): number => k <= 0 || best <= 0 ? 0 : Math.min(1, (k / best) ** 1.6) * smooth(0.14, 0.3, k / best);
/** What lies at a point, for the grain of the ground (page.ts `way`). The old makers' places have 0 to 4, 8 and 9 (makers/ground/core/src/land.rs); snow is theirs. */
export const LIES = { snow: 2, soil: 5, litter: 6, green: 7, moss: 10, sand: 11, rock: 12 } as const;
/** What the small plants of a place of the 8 m lattice ask of its ground together, and those that ask the most of it: by number, how well each does there. */
interface Load { all: number; /** Of the one that does best. */ best: number; chief: { q: number; k: number }[] }
/** So many kinds make the colour of a place. */
const CHIEF = 7;
const takes = SMALL.map(name => {
  const W = WANTS[name]!, plant = PLANT[name as keyof typeof PLANT];
  return Math.min(1, 0.55 * W.n * (W.s ?? 1) ** 2 * Math.min(0.3, plant.reach * plant.reach));
});
/** Width of the squares in which a company's ground is told, m; what a wood asks beyond its box (causes/stand.ts `pad`), m, and the causes by which its ground ends. */
const SQUARE_M = 8, WOOD_PAD_M = 26, ASKED_PAST_M = 24, CAUSES_OF_LAND = ['warmth', 'water', 'years', 'floraA', 'floraB', 'floraC', 'bank'] as const;
const unsalted = (h: Here) => 1 - 0.9 * smooth(0.1, 0.5, h.salt);
/** What a small plant needs of its place, each met from 0 to 1. */
const HERB_NEEDS = {
  water: (W: (typeof WANTS)[string], h: Here) => bell((h.wet - W.wet[0]) / W.wet[1]),
  light: (W: (typeof WANTS)[string], light: number) => bell((light - W.light[0]) / W.light[1]),
  warmth: (W: (typeof WANTS)[string], h: Here) => bell((h.T + 0.1 * (h.swing - SWING) - W.T[0]) / W.T[1]),
  soil: (h: Here) => smooth(0, 0.2, h.soil),
  slope: (h: Here) => smooth(1.7, 0.8, Math.hypot(h.gx, h.gy)),
  salt: (name: string, h: Here) => SALT.has(name) ? h.salt >= 0.08 : h.salt <= 0.35,
} as const;
/** All that grows on one planet. Kept as long as its planet's map is; cells ask it through `Ground`, which knows their height. */
export class Growth {
  readonly causes: Causes; private readonly s: Record<'rag' | 'fine' | 'flora' | 'home' | 'carpet', number>; private readonly stems = new Map<string, Stems<Fallen>>(); private readonly loads = new Map<string, Load>();
  readonly home?: Home;
  /** The land of the world's imagined life, which has part of the ground to itself; null: none, and all is the ordinary plants'. */
  readonly alien: AlienLand | null;
  constructor(readonly planet: Planet) { const p = planet.planet; this.alien = landOf(p.imagined, p, p.past?.star ?? 5772); if (p.past) this.home = homeOf(p.past, p.gravity, p.pressure); const of = (n: string) => stream(planet.planet.seed, `flora.${n}`) >>> 8; this.s = { rag: of('rag'), fine: of('fine'), flora: of('flora'), home: of('home'), carpet: of('carpet') };
    const { rag: s, flora: f } = this.s, rag = (x: number, y: number, k: number) => 0.3 * noise(x / 420, y / 420, k, s) + 0.1 * noise(x / 90, y / 90, k + 9, s);
    this.causes = new Causes(planet, (h, d, x, y, o) => { o[0] = (h.T + 0.32 * h.swing) / STEP_K + rag(x, y, 1); o[1] = Math.max(0, h.wet / STEP_WET + rag(x, y, 2) * smooth(0, 0.1, h.wet)); o[2] = Math.min(1.999, Math.max(0, Math.log(h.age / AGES_OF_WOOD[0]) / Math.log(3.27))); for (let k = 0; k < 3; k++) o[3 + k] = smooth(-0.05, 0.05, noise(d[0] * 5 + 40 * k, d[1] * 5, d[2] * 5, f)); }); }
  get sowing(): number { return this.s.carpet; }
  /** How much of the ground at a place that land has, 0 to 1. */
  claimed(face: number, x: number, y: number, h: Here = this.causes.at(face, x, y)): number { return this.alien ? claim(this.alien, h, this.causes.dir(face, x, y)) : 0; }
  /** Whether an ordinary plant keeps its place beside it: each by its own number, so that the border thins out. */
  stays(face: number, x: number, y: number, id: number): boolean { return !this.alien || U(id, 78) >= this.claimed(face, x, y); }
  /** A place with the unevenness that is finer than the lattice. */
  spot(face: number, x: number, y: number): Here & Spot {
    const h = this.causes.at(face, x, y), s = this.s.fine, k = 1 - Math.min(1, Math.max(0, 1 - h.bank / 14));
    return Object.assign({ ...h }, { z: h.h, wet: sat(h.wet + (0.05 * noise(x / 9, y / 9, 6, s) + 0.06 * noise(x / 31, y / 31, 7, s)) * smooth(0.03, 0.2, h.wet) * k), soil: sat(h.soil + (0.18 * noise(x / 13, y / 13, 8, s) + 0.1 * noise(x / 3.7, y / 3.7, 9, s)) * smooth(0, 0.3, h.soil)) });
  }
  /** Which companies share the ground at a place, and how much of it each has. */
  steps(face: number, x: number, y: number, h: Here = this.causes.at(face, x, y)): { step: Step; share: number }[] {
    const [a, p] = between(h.warmth), [b, q] = between(h.water), [c, r] = between(h.years), out: { step: Step; share: number }[] = [], flora = [h.floraA, h.floraB, h.floraC];
    for (let i = 0; i < 64; i++) {
      const bit = (k: number) => i >> k & 1, has = (k: number, w: number) => bit(k) ? w : 1 - w, share = has(0, p) * has(1, q) * has(2, r) * has(3, flora[0]!) * has(4, flora[1]!) * has(5, flora[2]!);
      if (share > 1e-3) out.push({ step: { warm: a + bit(0), wet: Math.max(0, b + bit(1)), age: c + bit(2), flora: i >> 3 }, share });
    }
    return out;
  }
  /** Whether trees may stand at a place, 0 to 1, whatever the climate: not in water, on ice, on a wall of rock or the open beach. */
  open(h: Here): number { return h.whole * (1 - h.snow) * smooth(1.15, 0.6, Math.hypot(h.gx, h.gy)) * smooth(0.04, 0.2, h.soil) * unsalted(h); }
  /** The land as the maker of woods asks it, for one company. */
  private land(face: number, step: Step): Country {
    const c = causeFor(step), seed = childOf(childOf(this.causes.seed, 'community', step.flora), 'stand', ((step.warm + 64) * 64 + step.wet) * 4 + step.age) >>> 8, at = (x: number, y: number) => this.spot(face, x, y);
    const part = (v: number, k: number) => {
      const i = Math.floor(v);
      if (k !== i && k !== i + 1) return 0;
      const f = smooth(0.34, 0.66, v - i);
      return k === i ? 1 - f : f;
    };
    let climate = 0;
    const takes = (warmth: number, water: number, years: number) => {
      climate = part(warmth, step.warm) * part(water, step.wet) * part(years, step.age);
      return climate > 0;
    };
    return { cause: c, seed, cover: 1, at, bank: (x, y) => this.causes.at(face, x, y).bank, base: 0, high: (x, y) => this.causes.at(face, x, y).h, ice: () => 0,
      land: (x, y) => {
        const h = this.causes.forWood(face, x, y, takes);
        if (!h || h.bank < 0) return 0;
        const share = climate * (step.flora & 1 ? h.floraA : 1 - h.floraA)
          * (step.flora & 2 ? h.floraB : 1 - h.floraB) * (step.flora & 4 ? h.floraC : 1 - h.floraC);
        const open = this.open(h);
        return open < 0.02 ? 0 : open * share;
      } };
  }
  /** Where in a box each company has any ground at all (`land`), in squares of the lattice's width: known from its nodes, before any tree is asked. None: null. */
  private reach(face: number, x0: number, y0: number, x1: number, y1: number): (step: Step) => Wanted | null {
    const nx = Math.ceil((x1 - x0) / SQUARE_M), ny = Math.ceil((y1 - y0) / SQUARE_M);
    const spans = Array.from({ length: nx * ny }, (_, k) => { const x = x0 + k % nx * SQUARE_M, y = y0 + Math.floor(k / nx) * SQUARE_M; return this.causes.span(face, x, y, x + SQUARE_M, y + SQUARE_M, CAUSES_OF_LAND); });
    return step => {
      const most = new Float64Array(nx * ny), away = new Uint8Array(nx * ny).fill(255), sides = [step.warm, step.wet, step.age];
      let a = nx, b = ny, c = -1, d = -1;
      spans.forEach(({ low, high }, k) => {
        if (high[6]! < 0) return;
        // As in `land`, where the square suits the company best; a little more, for the rounding.
        let share = 1.00001;
        for (let q = 0; q < 3; q++) share *= 1 - smooth(0.34, 0.66, Math.max(low[q]! - sides[q]!, sides[q]! - high[q]!) - 1e-5);
        for (let q = 0; q < 3; q++) share *= step.flora >> q & 1 ? high[3 + q]! : 1 - low[3 + q]!;
        if (share <= 0) return;
        most[k] = share; away[k] = 0; const i = k % nx, j = Math.floor(k / nx); a = Math.min(a, i); b = Math.min(b, j); c = Math.max(c, i); d = Math.max(d, j);
      });
      if (c < 0) return null;
      // Squares from each to the nearest that has some, along the farther axis: there and back.
      const pass = (from: number, by: number) => { for (let k = from; k >= 0 && k < nx * ny; k += by) { const i = k % nx, j = Math.floor(k / nx); for (const [p, q] of [[by, 0], [-by, by], [0, by], [by, by]] as const) { const m = i - p, n = j - q; if (m >= 0 && n >= 0 && m < nx && n < ny) away[k] = Math.min(away[k]!, away[n * nx + m]! + 1); } } };
      pass(0, 1); pass(nx * ny - 1, -1);
      const box = [x0 + a * SQUARE_M, y0 + b * SQUARE_M, x0 + (c + 1) * SQUARE_M, y0 + (d + 1) * SQUARE_M] as const;
      const at = (x: number, y: number) => Math.floor((y - y0) / SQUARE_M) * nx + Math.floor((x - x0) / SQUARE_M);
      return { box, most: (x, y) => most[at(x, y)] ?? 0, away: (x, y) => x >= x0 && y >= y0 && x < x0 + nx * SQUARE_M && y < y0 + ny * SQUARE_M ? (away[at(x, y)]! - 1) * SQUARE_M : Math.max(box[0] - x, x - box[2], box[1] - y, y - box[3]) };
    };
  }
  /** Every company of a box mixed, in the order of their names. */
  private *mixing(face: number, x0: number, y0: number, x1: number, y1: number, large: boolean, minimumBushM: number): Generator<undefined, { stems: Stem[]; fallen: Fallen[] }> {
    yield* this.causes.ready(face, x0 - WOOD_PAD_M - ASKED_PAST_M, y0 - WOOD_PAD_M - ASKED_PAST_M, x1 + WOOD_PAD_M + ASKED_PAST_M, y1 + WOOD_PAD_M + ASKED_PAST_M);
    const here = new Map<string, Step>(), n = Math.max(2, Math.ceil((x1 - x0) / 16));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) for (const { step } of this.steps(face, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n)) here.set(nameOf(step), step);
    const all: { s: Stem; of: number }[] = [], fallen: Fallen[] = [], reach = this.reach(face, x0 - WOOD_PAD_M, y0 - WOOD_PAD_M, x1 + WOOD_PAD_M, y1 + WOOD_PAD_M);
    for (const [of, [, step]] of [...here].sort((a, b) => a[0] < b[0] ? -1 : 1).entries()) {
      yield;
      const r = companyOf(step, this.home); if (!r.kinds.length && !r.bushes?.length) continue;
      const L = this.land(face, step), wanted = reach(step);
      if (!wanted) continue;
      const recipe = large ? {
        ...r, young: 0, standingOnly: minimumBushM > 0,
        bushes: r.bushes?.map(k => TREES[k.name]!.H >= minimumBushM ? k : { ...k, share: 0 }),
      } : r;
      const W = wood(L, recipe, x0, y0, x1, y1, (x, y, id) => { const u = U(id, 91); return u < wanted.most(x, y) && u < L.land!(x, y); }, wanted);
      // The maker thins bushes by light alone: here by their company's share of the ground too.
      for (const s of W.stems) all.push({ s, of });
      fallen.push(...W.fallen);
    }
    yield;
    // Two companies do not know of one another: of two trees in one place the larger has it. Nobody asks whether that one stands itself, so that the answer hangs on nothing farther off.
    const G = 12, cells = new Map<number, { x: number; y: number; of: number; size: number; s: Stem }[]>(), size = (s: Stem) => s.S.H * Math.min(1, s.age) ** 0.5;
    const cellOf = (i: number, j: number) => i * 0x100000 + j;
    if (here.size > 1) for (const { s, of } of all) if (!s.bush) {
      const k = cellOf(Math.floor(s.x / G), Math.floor(s.y / G)), l = cells.get(k), one = { x: s.x, y: s.y, of, size: size(s), s };
      if (l) l.push(one); else cells.set(k, [one]);
    }
    for (const l of cells.values()) l.sort((p, q) => q.size - p.size);
    const stands = ({ s, of }: { s: Stem; of: number }) => {
      const a = Math.floor(s.x / G), b = Math.floor(s.y / G), own = size(s);
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) for (const t of cells.get(cellOf(a + i, b + j)) ?? []) {
        // Largest first: from here on nobody takes the place of this one.
        if (t.size < own) break;
        if (t.of === of || t.size === own && t.s.id <= s.id) continue;
        const wide = s.bush ? 0.3 + t.s.S.D : Math.min(G, 0.42 * (s.R + t.s.R)), dx = t.x - s.x, dy = t.y - s.y;
        if (Math.abs(dx) < wide && Math.abs(dy) < wide && Math.hypot(dx, dy) < wide) return false;
      }
      return true;
    };
    const real = (x: number, y: number, id: number) => U(id, 77) < this.causes.crowds(face, x, y) && this.stays(face, x, y, id);
    return { stems: all.filter(e => real(e.s.x, e.s.y, e.s.id) && (here.size < 2 || stands(e))).map(e => e.s), fallen: fallen.filter(f => real(f.x, f.y, f.id)) };
  }
  stand(face: number, large = false, minimumBushM = 0): Stems<Fallen> {
    const k = `${face},${large},${minimumBushM}`; let s = this.stems.get(k);
    const mixing = (x0: number, y0: number, x1: number, y1: number) => this.mixing(face, x0, y0, x1, y1, large, minimumBushM);
    if (!s) this.stems.set(k, s = new Stems<Fallen>((x0, y0, x1, y1) => atOnce(mixing(x0, y0, x1, y1)), standTileM(large), 14, mixing));
    return s;
  }
  /** Share of the sky that the trees leave open, evenly between the maker's cells of a metre. */
  light(face: number, x: number, y: number): number { const s = this.stand(face), a = Math.floor(x - 0.5) + 0.5, b = Math.floor(y - 0.5) + 0.5, p = x - a, q = y - b; return mix(mix(s.light(a, b), s.light(a + 1, b), p), mix(s.light(a, b + 1), s.light(a + 1, b + 1), p), q); }
  /** How well a small plant does at a place, before it shares the ground with others. */
  thrive(name: string, h: Here, light: number, q = SMALL.indexOf(name)): number {
    const W = WANTS[name]!;
    if (!HERB_NEEDS.salt(name, h) || !SALT.has(name) && h.snow > 0.85) return 0;
    // Flower and mat alike have parts of the world and of the hillside where they are at home.
    const k = HERB_NEEDS.water(W, h) * HERB_NEEDS.light(W, light) * HERB_NEEDS.warmth(W, h) * HERB_NEEDS.soil(h) * HERB_NEEDS.slope(h) * (1 - h.snow);
    // The far ends of a bell are nobody's home.
    if (k < 0.03) return 0;
    const s = this.s.home, home = smooth(-0.25, 0.55, noise(h.x / 270, h.y / 270, q * 1.7, s) + 0.4 * noise(h.x / 3100, h.y / 3100, q * 2.3 + 500, s));
    return (k - 0.03) / 0.97 * (0.06 + 0.94 * home);
  }
  /** `l`: 1 in the open, 0 under trees. */
  private loadAt(face: number, i: number, j: number, l: 0 | 1): Load {
    const slot = (i & 7) + 8 * (j & 7) + 64 * l, old = this.near[slot];
    if (old && old.face === face && old.i === i && old.j === j) return old.value;
    const k = `${face},${i},${j},${l}`;
    const value = this.loads.get(k) ?? this.load(face, i, j, l, k);
    this.near[slot] = { face, i, j, value };
    return value;
  }
  private readonly near: { face: number; i: number; j: number; value: Load }[] = [];
  private load(face: number, i: number, j: number, l: 0 | 1, k: string): Load {
    const h = this.causes.at(face, i * 8, j * 8), each = SMALL.map((n, q) => ({ q, k: this.thrive(n, h, l ? 1 : 0.12, q), takes: takes[q]! })).filter(e => e.k > 0);
    // Who does best keeps the ground, and others in so far as they come near it.
    const best = each.reduce((a, e) => Math.max(a, e.k), 0);
    const v = { best, all: each.reduce((a, e) => a + e.takes * won(e.k, best), 0), chief: each.map(({ q, k: c }) => ({ q, k: c, leaf: won(c, best) * WANTS[SMALL[q]!]!.n * meanOf(SMALL[q]!).leafM2 })).sort((a, b) => b.leaf - a.leaf || a.q - b.q).slice(0, CHIEF).map(({ q, k: c }) => ({ q, k: c })) };
    if (this.loads.size > 20000) this.loads.clear(); this.loads.set(k, v); return v;
  }
  private round(x: number, y: number): { i: number; j: number; w: number }[] { const i = Math.floor(x / 8), j = Math.floor(y / 8), p = x / 8 - i, q = y / 8 - j; return [{ i, j, w: (1 - p) * (1 - q) }, { i: i + 1, j, w: p * (1 - q) }, { i, j: j + 1, w: (1 - p) * q }, { i: i + 1, j: j + 1, w: p * q }]; }
  /** Which share of its places a kind holds that does so well here, `k`: the open ground of a climate is covered by whoever bears it best, however well that is. Never more than all its places. */
  held(face: number, h: Here, light: number): (k: number) => number {
    const l = sat(light);
    let all = 0, best = 0;
    for (const { i, j, w } of this.round(h.x, h.y)) {
      if (w * l > 0) { const v = this.loadAt(face, i, j, 1); all += w * l * v.all; best += w * l * v.best; }
      if (w * (1 - l) > 0) { const v = this.loadAt(face, i, j, 0); all += w * (1 - l) * v.all; best += w * (1 - l) * v.best; }
    }
    const much = all > 0 ? 1.6 * h.grass * mix(0.45, 1, l) / all : 0; return k => much && k > 0 ? Math.min(1, won(k, best) * much) : 0;
  }
  /** Whether the small patches of a kind have a place, 0 to 1: the plants themselves stand by it, and the ground's colour from afar. */
  patch(q: number, x: number, y: number): number { const W = WANTS[SMALL[q]!]!, s = this.s.carpet; return 0.1 + 0.9 * smooth(-0.25, 0.4, noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, s + 5) + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, s + 6)); }
  /** The small plants of a place as a colour: how much of the ground their leaves hide, and what they send back together. The same kinds, patches and numbers as `plants` puts there. */
  carpet(face: number, x: number, y: number, light: number, sample: number): { cover: number; sent: V3 } {
    const l = sat(light), by = new Map<number, number>(), sent: V3 = [0, 0, 0], held = this.held(face, this.causes.at(face, x, y), light); let leaf = 0;
    for (const { i, j, w } of this.round(x, y)) for (const [o, m] of [[1, l], [0, 1 - l]] as const) if (w * m > 0.01) for (const c of this.loadAt(face, i, j, o).chief) by.set(c.q, (by.get(c.q) ?? 0) + w * m * c.k);
    for (const [q, k] of by) { const W = WANTS[SMALL[q]!]!, m = meanOf(SMALL[q]!), shown = smooth(1.2 * W.patch, 0.4 * W.patch, sample), a = held(k) * W.n * (W.s ?? 1) ** 2 * m.leafM2 * (shown > 0 ? mix(0.55, this.patch(q, x, y), shown) : 0.55); leaf += a; for (let c = 0; c < 3; c++) sent[c]! += a * m.sent[c]!; }
    return leaf > 0 ? { cover: 1 - Math.exp(-1.3 * leaf), sent: scale(sent, 1 / leaf) } : { cover: 0, sent };
  }
}

/** All kinds that a tree or bush at a place could be of. */
export const treesAt = (growth: Growth, face: number, h: Here): readonly Species[] => { const { home } = growth, own = growth.steps(face, h.x, h.y).map(({ step }) => companyOf(step, home)).flatMap(c => [...c.kinds, ...c.first ?? [], ...c.bushes ?? []]).map(k => TREES[k.name]!); return [...own, ...home ? [0, 1, 2].flatMap(layer => kindsNear(home, h.T, h.wet, layer).map(n => TREES[n]!)) : [], ...!home || kinOf(home) > 0.02 ? [...TALL_ONES, ...LOW_ONES] : []].filter((S, i, all) => all.indexOf(S) === i); };
/** What the needs of a tree and of a small plant get of the ground at a place, beside their niche. */
export const treeGround = (h: Here) => ({ snow: 1 - h.snow, salt: unsalted(h), 'dry ground': h.whole });
export const herbNeeds = (name: string, h: Here, light: number) => { const W = WANTS[name]!; return { warmth: HERB_NEEDS.warmth(W, h), water: HERB_NEEDS.water(W, h), light: HERB_NEEDS.light(W, light), slope: HERB_NEEDS.slope(h), soil: HERB_NEEDS.soil(h), salt: Number(HERB_NEEDS.salt(name, h)), snow: 1 - h.snow }; };

/** Height over the world's zero at a point of the lattice, m, and depth of water there: from whoever knows it finest. */
export interface Level { high(x: number, y: number): number; deep(x: number, y: number): number }
/** One face's growth as the kinds and the ground's pages ask a place (places.ts `Living`): points on the world's lattice, heights over its zero. */
const LOOSE = { much: 0.5 };
export const standTileM = (large: boolean): number => large ? 288 : 96;
export function thrown(name: string, band: number): { few: boolean; fat: number; per: number } {
  const dens = WANTS[name]!.n, few = dens < 1.5, f = BANDS[band]!.thin, fat = few || f === 1 || !MAT.has(name) ? 1 : f === 2 ? 1.42 : 1.9;
  return { few, fat, per: few ? dens * 1.5 : dens / (fat * fat) * 1.25 };
}
export function stands(name: string, deepM: number): boolean { return name === 'water-lily' ? deepM >= 0.15 && deepM <= WADES[name]! : deepM <= (WADES[name] ?? 0); }
export class Ground implements Living {
  readonly herbs = HERBS; readonly sheds: readonly string[] = SHEDS; readonly autumn = 0; readonly sky = {};
  readonly view = { eye: [0, 0, 0] as V3, look: [1, 0, 0] as V3, fov: 60 };
  private readonly loose = new Map<string, Borne[]>();
  constructor(readonly of: Growth, readonly face: number, private readonly level: Level) {}
  *ready(box: readonly [number, number, number, number], { large = false, minimumBushM = 0, shade = false, padM = 0, borne = false } = {}): Generator<undefined, void> {
    const [x0, y0, x1, y1] = [box[0] - padM, box[1] - padM, box[2] + padM, box[3] + padM];
    yield* this.of.causes.ready(this.face, x0, y0, x1, y1);
    yield* this.of.stand(this.face, large, minimumBushM).ready(x0, y0, x1, y1);
    if (shade) yield* this.of.stand(this.face).readyLight(...box);
    if (borne) {
      for (const t of this.trees(...box)) { yield* readyOnTree(t.stem.S, t.E); yield; }
      this.loose.set(box.join(), yield* freeing(this.land, LOOSE, ...box));
    }
  }
  base(x: number, y: number): number { return this.level.high(x, y); }
  deep(x: number, y: number): number { return this.level.deep(x, y); }
  open(x: number, y: number): number { return this.of.light(this.face, x, y); }
  private get land(): Country { const c = this.of.causes, f = this.face; return { cause: { T: 10, swing: 10, wet: 0.5, soil: 0.8, age: 100 }, seed: c.seed, cover: 1, bank: (x, y) => c.at(f, x, y).bank, base: 0, ice: () => 0, high: (x, y) => this.level.high(x, y), at: (x, y) => ({ ...this.of.spot(f, x, y), z: this.level.high(x, y) }) }; }
  *trees(x0: number, y0: number, x1: number, y1: number, large = false, minimumBushM = 0, wanted?: (species: string, tree: ReturnType<typeof grownFor>) => boolean): Iterable<Grown> {
    for (const s of this.of.stand(this.face, large, minimumBushM).in(x0, y0, x1, y1)) {
      const tree = grownFor(s, undefined, false);
      if (!wanted || wanted(s.S.name, tree)) yield { x: s.x, y: s.y, z: this.level.high(s.x, s.y) - 0.05, stem: s, ...tree };
    }
  }
  *plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    const name = this.herbs[q]!, W = WANTS[name]!, { of, face } = this, f = BANDS[band]!.thin, { few, fat, per } = thrown(name, band), c = of.causes, s = of.sowing;
    // Nowhere in the box: known from its corners and middle, by the parts of the wants that change slowly.
    let most = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]] as const) { const h = c.at(face, mix(x0, x1, a), mix(y0, y1, b)); most = Math.max(most, bell(Math.max(0, Math.abs(h.wet - W.wet[0]) - 0.15 - (h.bank < 40 ? 1 : 0)) / W.wet[1]) * bell(Math.max(0, Math.abs(h.T + 0.1 * (h.swing - SWING) - W.T[0]) - 1) / W.T[1])); }
    if (most < 0.02) return;
    for (const t of few ? clumps(s + 40, 600 + q * 3, per, 4.5, Math.max(0.25, W.patch * 0.14), x0, y0, x1, y1) : even(s + 41, 600 + q * 3 + f, per, x0, y0, x1, y1)) {
      const draw = U(t.id, 1), patch = of.patch(q, t.x, t.y), area = c.crowds(face, t.x, t.y);
      if (draw > patch * amount * area) continue;
      const p = of.spot(face, t.x, t.y); if (p.bank < -5) continue; const light = of.light(face, t.x, t.y), k = of.thrive(name, p, light, q);
      if (k <= 0 || draw > of.held(face, p, light)(k) * patch * amount * area || !of.stays(face, t.x, t.y, t.id)) continue;
      const deep = p.bank < 12 ? this.level.deep(t.x, t.y) : 0, lily = name === 'water-lily'; if (!stands(name, deep)) continue;
      // The level over fresh water is the water's: what stands in it has its foot on the bed.
      const z = this.level.high(t.x, t.y) - (lily || !deep ? 0 : deep);
      yield { x: t.x, y: t.y, z: z - 0.004, up: unit([-p.gx * 0.45, -p.gy * 0.45, 1]), turn: TAU * U(t.id, 5), size: fat * (W.s ?? 1) * Math.exp(0.28 * (Math.sqrt(-2 * Math.log(1 - U(t.id, 2))) * Math.cos(TAU * U(t.id, 3)))) * (0.62 + 0.38 * smooth(0.05, 0.5, k)), form: t.id & 3, own: U(t.id, 4) };
    }
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> {
    if (!fine) { yield* onTrees(this.trees(x0, y0, x1, y1)); for (const s of this.loose.get([x0, y0, x1, y1].join()) ?? freed(this.land, LOOSE, x0, y0, x1, y1)) { const h = this.of.causes.at(this.face, s.at[0], s.at[1]); if (h.bank > 0 && U(Math.round(s.at[0] * 64) ^ Math.round(s.at[1] * 64) << 9, 3) < (0.08 + 0.92 * Math.max(smooth(0.6, 0.15, h.soil), smooth(0.25, 0.6, Math.hypot(h.gx, h.gy)))) * this.of.causes.crowds(this.face, s.at[0], s.at[1])) yield s; } }
    else { const h = this.of.causes.at(this.face, (x0 + x1) / 2, (y0 + y1) / 2); if (h.salt > 0.05 && h.T > 20) yield* breathing({ ...this.land, water: 0 }, x0, y0, x1, y1); }
  }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> { const site: Site = this.land; yield* litter(site, this.of.stand(this.face), 1, x0, y0, x1, y1); }
  *logs(x0: number, y0: number, x1: number, y1: number): Iterable<Log> {
    for (const s of this.of.stand(this.face).fallen(x0, y0, x1, y1)) { const z = this.level.high(s.x, s.y); yield { x: s.x, y: s.y, z, turn: s.turn, species: s.S.name, log: { r: Math.round(1000 * s.r) / 1000, L: Math.round(100 * s.L) / 100, ground: [-0.5, -0.25, 0, 0.25, 0.5].map(t => Math.round(1000 * (this.level.high(s.x + Math.cos(s.turn) * s.L * t, s.y + Math.sin(s.turn) * s.L * t) - z)) / 1000), id: s.id } }; }
  }
  /** Height and colour of the ground close by, as caused.ts has them: soil by its climate, mould under trees, moss, turf, rock where it is steep. `land`: the colour that the planet's own soils have there. */
  ground(x: number, y: number, sample: number, land?: V3): { z: number; sent: V3; way: number } {
    const h = this.of.spot(this.face, x, y), c = causeOf(h), n = noise(x / 2.3, y / 2.3, 1, 9) * (sample < 1.2 ? 1 : 0) + noise(x / 11, y / 11, 1, 10) * (sample < 6 ? 1 : 0) + noise(x / 75, y / 75, 1, 11), d = noise(x / 0.33, y / 0.33, 2, 12) * smooth(0.16, 0.08, sample), sl = Math.hypot(h.gx, h.gy);
    const under = h.bank < 0 ? 0 : sat(1.3 - 1.5 * this.of.light(this.face, x, y)) * Math.min(1, litterMass(c)), soil = land ? lerp(land, earth(c), 0.75 * smooth(0.1, 0.5, h.soil)) : earth(c);
    let v = scale(soil, 1 + 0.16 * n + 0.1 * d);
    v = lerp(v, scale(lerp([0.115, 0.074, 0.042], [0.06, 0.042, 0.027], smooth(0.35, 0.75, h.wet)), 1 + 0.25 * d), under);
    const moss = 0.6 * smooth(0.55, 0.85, h.wet) * smooth(-0.1, 0.6, n * 0.5 + 0.35 * d + 0.4 * (h.wet - 0.5)) * smooth(18, 6, h.T) * smooth(-12, -4, h.T); let green = 0;
    v = lerp(v, [0.062, 0.088, 0.022], moss);
    if (h.bank > 0) {
      // Near by the plants themselves stand on their soil; where only wide texels show it, the ground has their colour, in their patches. Tufts catch the light and hide it from one another: a grain of a hand's width.
      const open = this.of.light(this.face, x, y), carpet = this.of.carpet(this.face, x, y, open, sample), tuft = noise(x / 0.21, y / 0.21, 7, 21) * smooth(0.12, 0.05, sample) + 0.7 * noise(x / 0.8, y / 0.8, 8, 22) * smooth(0.5, 0.2, sample), gone = mix(0.45, 1, smooth(0.015, 0.07, sample));
      green = Math.min(0.97, carpet.cover * gone * (1 + 0.15 * tuft)); v = lerp(v, scale(carpet.sent, Math.max(0.4, 1 + 0.22 * tuft + 0.1 * n)), green);
    }
    const theirs = this.of.claimed(this.face, x, y, h); if (theirs > 0) { v = lerp(v, groundOf(this.of.alien!, h, this.of.causes.dir(this.face, x, y), sample), theirs); green *= 1 - theirs; }
    v = scale(v, 1 - 0.45 * smooth(3, 0, h.bank));
    const rock = smooth(0.84, 1, sl + 0.1 * n + 0.1 * d); if (rock > 0) v = lerp(v, rockTone(x, y, h.h, sample), rock);
    const snow = smooth(0.35, 0.65, h.snow + 0.12 * n * smooth(0.05, 0.3, h.snow)); if (snow > 0) v = lerp(v, [0.8, 0.82, 0.85], snow);
    // Whatever has the most of the point, from the top down. Sand: thin dry soil, and the beach.
    const way = snow > 0.5 ? LIES.snow : rock > 0.5 ? LIES.rock : green > 0.5 ? LIES.green : moss * (1 - theirs) > 0.3 ? LIES.moss : under * (1 - theirs) > 0.5 ? LIES.litter : h.soil < 0.25 && h.wet < 0.25 || h.salt > 0.05 && h.h < 4 ? LIES.sand : LIES.soil;
    return { z: h.h, sent: v, way };
  }
}
/** Rise over run up to which one stands at ease, and beyond which nobody would choose to; how far aside one goes to find easier ground, m. */
const EASY = 0.35, ASIDE_M = 200, FEET_M = 0.6;
export const STEEP = 0.6;
/** Rise over run of the ground at a place, over some 8 m, or under one's feet where that is steeper and `high` says how high the ground is, m, in texels so wide. */
export function slopeAt(g: Growth, d: V3, high?: (d: V3, cellM: number) => number): number {
  const c = g.causes, f = faceOf([...d]), [x, y] = c.onFace(f.face, f.u, f.v), h = c.at(f.face, x, y), wide = Math.hypot(h.gx, h.gy); if (!high) return wide;
  const at = (a: number, b: number) => high(c.dir(f.face, x + a, y + b), FEET_M / 2); return Math.max(wide, Math.hypot(at(FEET_M, 0) - at(-FEET_M, 0), at(0, FEET_M) - at(0, -FEET_M)) / (2 * FEET_M));
}
/**
 * The place nearest to one, on the ground's axes, where somebody can stand among what grows: on land, `dryM` from water, with `roomM` to every trunk and bush and on ground that is not steep, within some 25 m; from a steep
 * place first to the nearest easy ground, a ledge or the valley's floor. Where the wood is too close or all is steep, the best there is; null where there is only water.
 */
export function clearing(g: Growth, d: V3, high?: (d: V3, cellM: number) => number, roomM = 2.5, dryM = 3): V3 | null {
  const c = g.causes, f = faceOf([...d]); let [x, y] = c.onFace(f.face, f.u, f.v), aside = false;
  if (slopeAt(g, d) > EASY) for (let r = 8, n = 0; r <= ASIDE_M && !aside; r += 8) for (let k = 0, m = Math.ceil(0.8 * r / 8) + 5; k < m && !aside; k++, n++) { const a = 2 * Math.PI * k / m + r, px = x + r * Math.cos(a), py = y + r * Math.sin(a), h = c.at(f.face, px, py); if (h.bank >= dryM && h.h > 0 && Math.hypot(h.gx, h.gy) <= EASY) { x = px; y = py; aside = true; } }
  const R = 25, stems = g.stand(f.face).in(x - R - 6, y - R - 6, x + R + 6, y + R + 6);
  // What imagined life has there may stand higher than any tree.
  const others = g.alien ? [...inTheWay(g.alien, c, f.face, x - R - 6, y - R - 6, x + R + 6, y + R + 6)] : [];
  let best: V3 | null = null, most = -Infinity;
  for (let k = 0; k < 220; k++) {
    const r = R * Math.sqrt(k / 220), a = k * 2.399963, px = x + r * Math.cos(a), py = y + r * Math.sin(a), h = c.at(f.face, px, py); if (h.bank < dryM) continue;
    let room = roomM; for (const s of stems) room = Math.min(room, Math.hypot(s.x - px, s.y - py) - (s.bush ? s.R : 0.5 * s.S.D * Math.min(1, s.age)));
    for (const s of others) room = Math.min(room, Math.hypot(s.x - px, s.y - py) - s.R);
    // A tenth steeper than easy weighs as much as a trunk half a metre nearer.
    room -= 5 * Math.max(0, Math.hypot(h.gx, h.gy) - EASY); if (room <= most + 1e-9) continue;
    const spot = k || aside ? c.dir(f.face, px, py) : d; room -= 5 * Math.max(0, slopeAt(g, spot, high) - Math.max(EASY, Math.hypot(h.gx, h.gy)));
    if (room > most + 1e-9) { most = room; best = spot; if (room >= roomM) break; }
  }
  return best;
}
const grown = new Map<string, Growth>();
/** The growth of a planet, made once in each worker. */
export function growthOf(p: Planet): Growth {
  // With imagined life and without it the map is the same, what grows is not.
  const k = `${p.planet.imagined ?? ''}|${keyOf(p.planet, p.radiusM)}`; let g = grown.get(k);
  if (!g || g.planet.globe !== p.globe) { grown.set(k, g = new Growth(p)); if (grown.size > 2) grown.delete(grown.keys().next().value!); }
  return g;
}
