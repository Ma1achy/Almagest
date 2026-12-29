/**
 * What grows on a world that nobody drew: the woods and plants of living-places (caused.ts), whose causes are asked of the planet's own maps (body/living/causes.ts) and not of a record.
 * Who is there follows from needs alone: trees from their niches (old/species.ts), small plants from their wants (old/place.ts). No place and no biome is named.
 *
 * The maker of woods takes one cause for a whole wood. So the causes are cut into steps, each with a company of its own that is the same all over the world, and where one step goes over into the
 * next both stand mixed, by their share of the ground. Points of a company lie on the lattice of the world (causes/points.ts): any two who ask for the same ground get the same trees.
 */
import { byName, childOf, draw } from '../../core/chain';
import { stream } from '../../core/stream';
import { claim, groundOf, landOf, type Land as AlienLand } from '../../alien/wild/claim';
import { inTheWay } from '../../alien/wild/stand';
import { faceOf } from '../../photometric/body/land/cube';
import { hash4 } from '../../photometric/body/land/noise';
import { Causes, causeOf, fireOf, type Here } from '../../photometric/body/living/causes';
import { keyOf, type Living as Planet } from '../../photometric/body/living/relief';
import { PLANT } from '../../kinds/herb/plants';
import { TAU, type V3, mix, noise, sat, scale, smooth, unit } from '../kit';
import { meanOf } from '../herbs/carpet';
import { ALWAYS, SHEDS } from '../herbs/litter';
import { WARM_WANTS } from '../herbs/tropics';
import { APART, SALT } from '../herbs/wants';
import '../old/flora';
import '../old/more-places';
import { BUSHES, SPECIES } from '../old/species';
import { WANTS as DRAWN } from '../old/place';
import type { Species } from '../old/grow';
import { INVENTED, TREES } from '../trees/all';
import { homeOf, isWild, kindsNear, type Home } from '../trees/wild';
import { type Borne, breathing, freed, onTrees } from './borne';
import { type Cause, closure, litterMass } from './causes/cause';
import { type Country, earth, rockTone } from './causes/land';
import { clumps, even } from './causes/points';
import { type Fallen, type Kind, type Recipe, wood } from './causes/stand';
import { BANDS, litter, type Log, type Sprout } from './floor';
import type { Grown, Living } from './places';
import { type Spot, bell } from './site';
import { eastOf, meanWind } from '../../photometric/body/living/globe';
import { packed, yields } from '../vary';
import { Stems, type Stem, pooled } from './wood';

const lerp = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;

/* ---- Who could be there ---- */
/** Trees of other places' own making: burnt, laden with snow, of a red or a heavy world; and two that are known ones once more, for a place of their own. */
const NOT_WILD = /^(dusk|heavy|charred|laden|first|young)-|^(date|oak-of-the-north)$|:/;
const wild = (all: Readonly<Record<string, Species>>) => Object.values(all).filter(S => !INVENTED.has(S.name) && !NOT_WILD.test(S.name)).sort((a, b) => a.name < b.name ? -1 : 1);
const TALL_ONES = wild(SPECIES), LOW_ONES = wild(BUSHES);
const suits = (S: Species, T: number, wet: number) => bell((T - S.niche.T) / S.niche.dT) * bell((wet - S.niche.wet) / S.niche.dw);
/** Small plants of the ground. Not those that live on trees or under water, crops, and what came with a place of its own. */
const ELSEWHERE = new Set([...APART, 'sunflower', 'bracket', 'lichen']), KNOWN = Object.keys(DRAWN).filter(k => k in PLANT && !k.includes(':') && !ELSEWHERE.has(k) || k === 'twigs').sort();
/** What they want: the table of the drawn places, and that of hot land (herbs/tropics.ts), which only worlds that nobody drew read. Its kinds come last, so that the others keep their numbers. */
export const WANTS: typeof DRAWN = { ...DRAWN, ...WARM_WANTS };
const SMALL = [...KNOWN, ...Object.keys(WARM_WANTS).filter(k => !KNOWN.includes(k)).sort()];
export const HERBS: readonly string[] = SMALL;
/** The trees whose fallen leaves are made, and by which of them the leaves of any other kind go: the nearest in shape, size and slimness. Needles, fronds and leaves of a tuft leave none here. */
const LEAVES = [...SHEDS, ...ALWAYS] as readonly string[], shed = new Map<string, string | null>();
export function shedOf(S: Species): string | null {
  let n = shed.get(S.name); if (n !== undefined) return n;
  n = LEAVES.includes(S.name) ? S.name : null;
  if (!n && (S.form === 'crown' || S.form === 'whorl') && S.leaf.shape !== 'needle') { const far = (k: string) => { const a = SPECIES[k]!.leaf, b = S.leaf; return Math.abs(Math.log(a.L / b.L)) + Math.abs(Math.log(a.W / a.L / (b.W / b.L))) + (a.shape === b.shape ? 0 : 0.5); }; n = LEAVES.reduce((a, k) => far(k) < far(a) ? k : a); }
  shed.set(S.name, n); return n;
}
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
/** What lies at a point, for the grain of the ground (page.ts `way`). The old makers' places have 0 to 4, 8 and 9 (ground/core/src/land.rs); snow is theirs. */
export const LIES = { snow: 2, soil: 5, litter: 6, green: 7, moss: 10, sand: 11, rock: 12 } as const;
/** What the small plants of a place of the 8 m lattice ask of its ground together, and those that ask the most of it: by number, how well each does there. */
interface Load { all: number; /** Of the one that does best. */ best: number; chief: { q: number; k: number }[] }
/** So many kinds make the colour of a place. */
const CHIEF = 7;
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
  /** The share of one of them. */
  private shareOf(s: Step, h: Here): number {
    const of = (v: number, k: number) => { const [i, f] = between(v); return k === i ? 1 - f : k === i + 1 ? f : 0; }, bit = (k: number, w: number) => s.flora >> k & 1 ? w : 1 - w, w = of(h.warmth, s.warm);
    return w && w * of(h.water, s.wet) * of(h.years, s.age) * bit(0, h.floraA) * bit(1, h.floraB) * bit(2, h.floraC);
  }
  /** Whether trees may stand at a place, 0 to 1, whatever the climate: not in water, on ice, on a wall of rock or the open beach. */
  private open(h: Here): number { return h.whole * (1 - h.snow) * smooth(1.15, 0.6, Math.hypot(h.gx, h.gy)) * smooth(0.04, 0.2, h.soil) * (1 - 0.9 * smooth(0.1, 0.5, h.salt)); }
  /** The land as the maker of woods asks it, for one company. */
  private land(face: number, step: Step): Country {
    const c = causeFor(step), seed = childOf(childOf(this.causes.seed, 'community', step.flora), 'stand', ((step.warm + 64) * 64 + step.wet) * 4 + step.age) >>> 8, at = (x: number, y: number) => this.spot(face, x, y);
    return { cause: c, seed, cover: 1, at, bank: (x, y) => this.causes.at(face, x, y).bank, base: 0, high: (x, y) => this.causes.at(face, x, y).h, ice: () => 0,
      land: (x, y) => { const h = this.causes.at(face, x, y), o = this.open(h); return o < 0.02 || h.bank < 0 ? 0 : o * this.shareOf(step, h); } };
  }
  /** Every company of a box mixed, in the order of their names. */
  private mixed(face: number, x0: number, y0: number, x1: number, y1: number, large: boolean): { stems: Stem[]; fallen: Fallen[] } {
    const here = new Map<string, Step>(), n = Math.max(2, Math.ceil((x1 - x0) / 16));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) for (const { step } of this.steps(face, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n)) here.set(nameOf(step), step);
    const all: { s: Stem; of: number }[] = [], fallen: Fallen[] = [];
    [...here].sort((a, b) => a[0] < b[0] ? -1 : 1).forEach(([, step], of) => {
      const r = companyOf(step, this.home); if (!r.kinds.length && !r.bushes?.length) return;
      const L = this.land(face, step), W = wood(L, large ? { ...r, young: 0 } : r, x0, y0, x1, y1);
      // The maker thins bushes by light alone: here by their company's share of the ground too.
      for (const s of W.stems) if (!s.bush || U(s.id, 91) < L.land!(s.x, s.y)) all.push({ s, of });
      fallen.push(...W.fallen);
    });
    // Two companies do not know of one another: of two trees in one place the larger has it. Nobody asks whether that one stands itself, so that the answer hangs on nothing farther off.
    const cells = new Map<string, { s: Stem; of: number }[]>(), G = 12, size = (s: Stem) => s.S.H * Math.min(1, s.age) ** 0.5;
    if (here.size > 1) for (const e of all) { const k = `${Math.floor(e.s.x / G)},${Math.floor(e.s.y / G)}`, l = cells.get(k); if (l) l.push(e); else cells.set(k, [e]); }
    const stands = ({ s, of }: { s: Stem; of: number }) => { const a = Math.floor(s.x / G), b = Math.floor(s.y / G); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) for (const t of cells.get(`${a + i},${b + j}`) ?? []) if (t.of !== of && !t.s.bush && Math.hypot(t.s.x - s.x, t.s.y - s.y) < (s.bush ? 0.3 + t.s.S.D : Math.min(G, 0.42 * (s.R + t.s.R)))) { const d = size(t.s) - size(s); if (d > 0 || d === 0 && t.s.id > s.id) return false; } return true; };
    const real = (x: number, y: number, id: number) => U(id, 77) < this.causes.crowds(face, x, y) && this.stays(face, x, y, id);
    return { stems: all.filter(e => real(e.s.x, e.s.y, e.s.id) && (here.size < 2 || stands(e))).map(e => e.s), fallen: fallen.filter(f => real(f.x, f.y, f.id)) };
  }
  stand(face: number, large = false): Stems<Fallen> {
    const k = `${face},${large}`; let s = this.stems.get(k);
    if (!s) this.stems.set(k, s = new Stems<Fallen>((x0, y0, x1, y1) => this.mixed(face, x0, y0, x1, y1, large), large ? 288 : 96, 14));
    return s;
  }
  /** Share of the sky that the trees leave open, evenly between the maker's cells of a metre. */
  light(face: number, x: number, y: number): number { const s = this.stand(face), a = Math.floor(x - 0.5) + 0.5, b = Math.floor(y - 0.5) + 0.5, p = x - a, q = y - b; return mix(mix(s.light(a, b), s.light(a + 1, b), p), mix(s.light(a, b + 1), s.light(a + 1, b + 1), p), q); }
  /** How well a small plant does at a place, before it shares the ground with others. */
  thrive(name: string, h: Here, light: number): number {
    const W = WANTS[name]!, bare = Math.hypot(h.gx, h.gy);
    if (SALT.has(name) ? h.salt < 0.08 : h.salt > 0.35 || h.snow > 0.85) return 0;
    // Flower and mat alike have parts of the world and of the hillside where they are at home.
    const q = SMALL.indexOf(name), s = this.s.home, home = smooth(-0.25, 0.55, noise(h.x / 270, h.y / 270, q * 1.7, s) + 0.4 * noise(h.x / 3100, h.y / 3100, q * 2.3 + 500, s));
    const k = bell((h.wet - W.wet[0]) / W.wet[1]) * bell((light - W.light[0]) / W.light[1]) * bell((h.T + 0.1 * (h.swing - SWING) - W.T[0]) / W.T[1]) * smooth(0, 0.2, h.soil) * smooth(1.7, 0.8, bare) * (1 - h.snow);
    // The far ends of a bell are nobody's home.
    return k < 0.03 ? 0 : (k - 0.03) / 0.97 * (0.06 + 0.94 * home);
  }
  /** `l`: 1 in the open, 0 under trees. */
  private loadAt(face: number, i: number, j: number, l: 0 | 1): Load {
    const k = `${face},${i},${j},${l}`; let v = this.loads.get(k); if (v) return v;
    const h = this.causes.at(face, i * 8, j * 8), each = SMALL.map((n, q) => { const W = WANTS[n]!, p = PLANT[n as keyof typeof PLANT], k_ = this.thrive(n, h, l ? 1 : 0.12); return { q, k: k_, takes: Math.min(1, 0.55 * W.n * (W.s ?? 1) ** 2 * Math.min(0.3, p.reach * p.reach)) }; }).filter(e => e.k > 0);
    // Who does best keeps the ground, and others in so far as they come near it.
    const best = each.reduce((a, e) => Math.max(a, e.k), 0);
    v = { best, all: each.reduce((a, e) => a + e.takes * won(e.k, best), 0), chief: each.map(({ q, k: c }) => ({ q, k: c, leaf: won(c, best) * WANTS[SMALL[q]!]!.n * meanOf(SMALL[q]!).leafM2 })).sort((a, b) => b.leaf - a.leaf || a.q - b.q).slice(0, CHIEF).map(({ q, k: c }) => ({ q, k: c })) };
    if (this.loads.size > 20000) this.loads.clear(); this.loads.set(k, v); return v;
  }
  private round(x: number, y: number): { i: number; j: number; w: number }[] { const i = Math.floor(x / 8), j = Math.floor(y / 8), p = x / 8 - i, q = y / 8 - j; return [{ i, j, w: (1 - p) * (1 - q) }, { i: i + 1, j, w: p * (1 - q) }, { i, j: j + 1, w: (1 - p) * q }, { i: i + 1, j: j + 1, w: p * q }]; }
  /** Which share of its places a kind holds that does so well here, `k`: the open ground of a climate is covered by whoever bears it best, however well that is. Never more than all its places. */
  held(face: number, h: Here, light: number): (k: number) => number {
    const { x, y } = h, l = sat(light); let all = 0, best = 0; for (const { i, j, w } of this.round(x, y)) for (const [o, m] of [[1, l], [0, 1 - l]] as const) if (w * m > 0) { const v = this.loadAt(face, i, j, o); all += w * m * v.all; best += w * m * v.best; }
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

/** Height over the world's zero at a point of the lattice, m, and depth of water there: from whoever knows it finest. */
export interface Level { high(x: number, y: number): number; deep(x: number, y: number): number }
/** One face's growth as the kinds and the ground's pages ask a place (places.ts `Living`): points on the world's lattice, heights over its zero. */
export class Ground implements Living {
  readonly herbs = HERBS; readonly sheds = LEAVES; readonly autumn = 0; readonly sky = {};
  readonly view = { eye: [0, 0, 0] as V3, look: [1, 0, 0] as V3, fov: 60 };
  constructor(readonly of: Growth, readonly face: number, private readonly level: Level) {}
  base(x: number, y: number): number { return this.level.high(x, y); }
  deep(x: number, y: number): number { return this.level.deep(x, y); }
  open(x: number, y: number): number { return this.of.light(this.face, x, y); }
  private get land(): Country { const c = this.of.causes, f = this.face; return { cause: { T: 10, swing: 10, wet: 0.5, soil: 0.8, age: 100 }, seed: c.seed, cover: 1, bank: (x, y) => c.at(f, x, y).bank, base: 0, ice: () => 0, high: (x, y) => this.level.high(x, y), at: (x, y) => ({ ...this.of.spot(f, x, y), z: this.level.high(x, y) }) }; }
  *trees(x0: number, y0: number, x1: number, y1: number, large = false): Iterable<Grown> {
    for (const s of this.of.stand(this.face, large).in(x0, y0, x1, y1)) yield { x: s.x, y: s.y, z: this.level.high(s.x, s.y) - 0.05, stem: s, ...this.ownWay(s) };
  }
  /** Its shape of the pool, its number, and how it leans: down a slope and away from the wind that blows there most, as far as its kind gives way. */
  private ownWay(s: Stem): ReturnType<typeof pooled> & { vary: number } {
    const p = pooled(s), c = this.of.causes, h = c.at(this.face, s.x, s.y), give = yields(s.S), planet = this.of.planet.planet, bears = { ...p.bears, g: Math.max(1, Math.round(planet.gravity / 0.981)) / 10 }; if (s.bush) return { ...p, bears, vary: packed(p.n) };
    const d = c.dir(this.face, s.x, s.y), axis = (x: number, y: number) => { const e = c.dir(this.face, s.x + x, s.y + y), v: V3 = [e[0] - d[0], e[1] - d[1], e[2] - d[2]], l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, X = axis(20, 0), Y = axis(0, 20), east = eastOf(d), north = [d[1] * east[2] - d[2] * east[1], d[2] * east[0] - d[0] * east[2], d[0] * east[1] - d[1] * east[0]], [e, n] = meanWind(planet, d), air = Math.min(2, (planet.pressure / 101325) ** 0.5) * 0.0035;
    const steep = Math.hypot(h.gx, h.gy), down = steep > 0 ? 0.05 * Math.min(1, steep) / steep : 0, blown = (a: number[]) => air * a.reduce((t, x, i) => t + x * (e * east[i]! + n * north[i]!), 0), x = give * (blown(X) - down * h.gx), y = give * (blown(Y) - down * h.gy), k = Math.min(1, 0.09 / Math.max(1e-9, Math.hypot(x, y))), co = Math.cos(s.yaw), si = Math.sin(s.yaw);
    // On the tree's own axes, which are turned by its yaw.
    return { ...p, bears, vary: packed(p.n, [k * (x * co + y * si), k * (y * co - x * si)]) };
  }
  *plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    const name = this.herbs[q]!, W = WANTS[name]!, { of, face } = this, dens = W.n, few = dens < 1.5, f = BANDS[band]!.thin, fat = few || f === 1 || !MAT.has(name) ? 1 : f === 2 ? 1.42 : 1.9, per = few ? dens * 1.5 : dens / (fat * fat) * 1.25, c = of.causes, s = of.sowing;
    // Nowhere in the box: known from its corners and middle, by the parts of the wants that change slowly.
    let most = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]] as const) { const h = c.at(face, mix(x0, x1, a), mix(y0, y1, b)); most = Math.max(most, bell(Math.max(0, Math.abs(h.wet - W.wet[0]) - 0.15 - (h.bank < 40 ? 1 : 0)) / W.wet[1]) * bell(Math.max(0, Math.abs(h.T + 0.1 * (h.swing - SWING) - W.T[0]) - 1) / W.T[1])); }
    if (most < 0.02) return;
    for (const t of few ? clumps(s + 40, 600 + q * 3, per, 4.5, Math.max(0.25, W.patch * 0.14), x0, y0, x1, y1) : even(s + 41, 600 + q * 3 + f, per, x0, y0, x1, y1)) {
      const p = of.spot(face, t.x, t.y); if (p.bank < -5) continue; const light = of.light(face, t.x, t.y), k = of.thrive(name, p, light);
      if (k <= 0 || U(t.id, 1) > of.held(face, p, light)(k) * of.patch(q, t.x, t.y) * amount * c.crowds(face, t.x, t.y) || !of.stays(face, t.x, t.y, t.id)) continue;
      const deep = p.bank < 12 ? this.level.deep(t.x, t.y) : 0, lily = name === 'water-lily'; if (lily ? deep < 0.15 || deep > WADES[name]! : deep > (WADES[name] ?? 0)) continue;
      // The level over fresh water is the water's: what stands in it has its foot on the bed.
      const z = this.level.high(t.x, t.y) - (lily || !deep ? 0 : deep);
      yield { x: t.x, y: t.y, z: z - 0.004, up: unit([-p.gx * 0.45, -p.gy * 0.45, 1]), turn: TAU * U(t.id, 5), size: fat * (W.s ?? 1) * Math.exp(0.28 * (Math.sqrt(-2 * Math.log(1 - U(t.id, 2))) * Math.cos(TAU * U(t.id, 3)))) * (0.62 + 0.38 * smooth(0.05, 0.5, k)), form: t.id & 3, own: U(t.id, 4) };
    }
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> {
    if (!fine) { yield* onTrees(this.trees(x0, y0, x1, y1)); for (const s of freed(this.land, { much: 0.5 }, x0, y0, x1, y1)) { const h = this.of.causes.at(this.face, s.at[0], s.at[1]); if (h.bank > 0 && U(Math.round(s.at[0] * 64) ^ Math.round(s.at[1] * 64) << 9, 3) < (0.08 + 0.92 * Math.max(smooth(0.6, 0.15, h.soil), smooth(0.25, 0.6, Math.hypot(h.gx, h.gy)))) * this.of.causes.crowds(this.face, s.at[0], s.at[1])) yield s; } }
    else { const h = this.of.causes.at(this.face, (x0 + x1) / 2, (y0 + y1) / 2); if (h.salt > 0.05 && h.T > 20) yield* breathing({ ...this.land, water: 0 }, x0, y0, x1, y1); }
  }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> {
    // As thick as what falls in a year lies: deep where it is cool, thin where it is hot and wet and rots in months (cause.ts `litterMass`).
    for (const l of litter(this.land, this.of.stand(this.face), 1, x0, y0, x1, y1, shedOf)) if (l.own < 0.25 + 0.75 * litterMass(causeOf(this.of.causes.at(this.face, l.x, l.y))) && this.of.stays(this.face, l.x, l.y, Math.round(l.own * 0xffffff))) yield l;
  }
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
