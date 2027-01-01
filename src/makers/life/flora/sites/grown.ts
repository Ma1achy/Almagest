import * as det from '../../../../core/math/det';
import { BoundedMap } from '../../../../core/memory/cache';
import { byName, childOf, draw } from '../../../../core/random/chain';
import { stream } from '../../../../core/stream';
import { claim, groundOf, landOf, type Land as AlienLand } from '../../alien/vegetation/claim';
import { inTheWay } from '../../alien/vegetation/stand';
import { faceOf } from '../../../../core/math/geometry/cube';
import { hash4 } from '../../../land/terrain/noise';
import { Causes, causeOf, fireOf, type Here } from '../../../land/planet-sites/living/ground/causes';
import { type Living as Planet } from '../../../land/planet-sites/living/ground/relief';
import { keyOf } from '../../../land/planet-sites/living/globe';
import { PLANT } from '../herbs/records';
import { TAU, type Vector3, mix, noise, sat, scale, smooth, unit } from '../kit';
import { meanOf } from '../herbs/carpet';
import { ALWAYS, SHEDS } from '../herbs/litter';
import { WARM_WANTS } from '../herbs/tropics';
import { APART, SALT } from '../herbs/wants';
import '../growth/flora';
import '../forest/more-places';
import { BUSHES, SPECIES } from '../growth/species';
import { WANTS as DRAWN } from '../places/place';
import { patchMean, patchShare } from './patch';
import type { Species } from '../growth/grow';
import { INVENTED, TREES } from '../trees/all';
import { homeOf, isWild, kindsNear, WILD_CROWN_RADIUS_M, type Home } from '../trees/wild';
import { type Borne, breathing, freed, freeing, onTrees, readyOnTree } from './borne';
import { type Cause, closure, litterMass } from './causes/cause';
import { type Country, earth, rockTone } from './causes/land';
import { clumps, even, type Wanted } from './causes/points';
import { type Fallen, type Kind, type Recipe, widestCrownM, wood } from './causes/stand';
import { BANDS, litter, type Log, type Sprout } from './wood/floor';
import type { Grown, Living } from './places';
import { type Spot, bell } from './site';
import { Stems, type Stem, grownFor } from './wood';
import { landPlantEra } from './era';
import { atOnce } from '../../../cosmos/galaxy/slices';

const lerp = (a: Vector3, b: Vector3, t: number): Vector3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;

const NOT_WILD = /^(dusk|heavy|charred|laden|first|young)-|^(date|oak-of-the-north)$|:/;
const wild = (all: Readonly<Record<string, Species>>) => Object.values(all).filter(S => !INVENTED.has(S.name) && !NOT_WILD.test(S.name)).sort((a, b) => a.name < b.name ? -1 : 1);
const TALL_ONES = wild(SPECIES), LOW_ONES = wild(BUSHES);
const STAND_CROWN_M = widestCrownM(Math.max(WILD_CROWN_RADIUS_M, ...TALL_ONES.map(s => s.R), ...LOW_ONES.map(s => s.R)));
const suits = (S: Species, T: number, wet: number) => bell((T - S.niche.T) / S.niche.dT) * bell((wet - S.niche.wet) / S.niche.dw);
const ELSEWHERE = new Set([...APART, 'sunflower', 'bracket', 'lichen']), KNOWN = Object.keys(DRAWN).filter(k => k in PLANT && !k.includes(':') && !ELSEWHERE.has(k) || k === 'twigs').sort();
export const WANTS: typeof DRAWN = { ...DRAWN, ...WARM_WANTS };
const SMALL = [...KNOWN, ...Object.keys(WARM_WANTS).filter(k => !KNOWN.includes(k)).sort()];
export const HERBS: readonly string[] = SMALL;
const LEAVES = [...SHEDS, ...ALWAYS] as readonly string[], shed = new BoundedMap<string, string | null>(1000);
export function shedOf(S: Species): string | null {
  let n = shed.get(S.name);
  if (n !== undefined) return n;
  n = LEAVES.includes(S.name) ? S.name : null;
  if (!n && (S.form === 'crown' || S.form === 'whorl') && S.leaf.shape !== 'needle') {
    const far = (k: string) => {
      const a = SPECIES[k]!.leaf, b = S.leaf;
      return Math.abs(det.log(a.L / b.L)) + Math.abs(det.log(a.W / a.L / (b.W / b.L))) + (a.shape === b.shape ? 0 : 0.5);
    };
    n = LEAVES.reduce((a, k) => far(k) < far(a) ? k : a);
  }
  shed.set(S.name, n);
  return n;
}
const WADES_M: Readonly<Record<string, number>> = { reed: 0.8, cattail: 0.6, 'water-lily': 1.6, iris: 0.12, sedge: 0.12, 'marsh-marigold': 0.08, horsetail: 0.35, samphire: 0.05 };
const MAT = new Set(['sward', 'fescue', 'meadow', 'lawn', 'moss', 'feather-moss', 'haircap', 'reindeer-lichen', 'sphagnum', 'bilberry', 'heather', 'feathergrass', 'tussock', 'sedge', 'reed']);

const STEP_K = 4, STEP_WET = 0.14, SWING = 14;
export const AGES_OF_WOOD = [28, 95, 300] as const;
export interface Step { warm: number; wet: number; age: number; flora: number }
const nameOf = (s: Step) => `${s.warm},${s.wet},${s.age},${s.flora}`;
export const causeFor = (s: Step): Cause => { const T = s.warm * STEP_K - 0.32 * SWING, wet = Math.min(1, s.wet * STEP_WET), fire = fireOf(T, wet); return { T, swing: SWING, wet, soil: 0.85, age: AGES_OF_WOOD[s.age]!, graze: 0.25, ...fire && { fire } }; };
const companies = new Map<string, Recipe>();
type UnitShare = number;
type Metres = number;
export const kinOf = (h: Home): UnitShare =>
  smooth(0.35, 0.1, Math.abs(h.g - 1))
  * smooth(1600, 700, Math.abs(h.star - 5800))
  * smooth(0.25, 0.6, h.light);
export function companyOf(s: Step, home?: Home): Recipe {
  const k = `${nameOf(s)}${home ? JSON.stringify(home) : ''}`, had = companies.get(k); if (had) return had;
  const c = causeFor(s), here = (S: Species) => 0.03 + 0.97 * smooth(0.4, 0.65, draw(byName(s.flora, 'species', S.name), 'flora.reached')), old = [0, 0.5, 1][s.age]!;
  const pick = (all: readonly Species[], weigh: (S: Species) => number, most: number, least: number): Kind[] => { const w = all.map(S => ({ name: S.name, share: weigh(S) })).sort((a, b) => b.share - a.share || (a.name < b.name ? -1 : 1)), top = w[0]?.share ?? 0; return top < least ? [] : w.filter(x => x.share > 0.25 * top).slice(0, most).map(x => ({ name: x.name, share: det.pow((x.share / top), 1.6) })); };
  const kin = home ? 0.55 * kinOf(home) : 1, own = (layer: number) => home ? kindsNear(home, c.T, c.wet, layer).map(n => TREES[n]!) : [], own2 = [...own(0), ...own(1)], ours = new Set(own2), much = (S: Species) => ours.has(S) ? here(S) : kin * here(S);
  const fresh = [...own2, ...kin > 0.02 ? TALL_ONES : []].filter(S => !(S.niche as { salt?: boolean }).salt), r: Recipe = {
    kinds: pick(fresh, S => suits(S, c.T, c.wet) * much(S) * mix(1.15 - S.niche.shade, 0.35 + 0.65 * S.niche.shade, old), 6, 0.02),
    first: pick(fresh, S => suits(S, c.T, c.wet) * much(S) * smooth(0.35, 0.05, S.niche.shade), 2, 0.05), bushes: pick([...own(2), ...kin > 0.02 ? LOW_ONES : []], S => suits(S, c.T, c.wet) * (isWild(S.name) ? 1 : kin) * here(S), 4, 0.02),
    young: 60 + 420 * closure(c),
    brush: mix(300, c.T < 2 ? 3400 : 700, smooth(0.45, 0.05, closure(c))) * smooth(0.03, 0.1, c.wet),
  };
  companies.set(k, r); return r;
}
const between = (v: number): [number, number] => { const i = Math.floor(v); return [i, smooth(0.34, 0.66, v - i)]; };

const won = (k: number, best: number): number => k <= 0 || best <= 0 ? 0 : Math.min(1, det.pow((k / best), 1.6)) * smooth(0.14, 0.3, k / best);
export const LIES = { snow: 2, soil: 5, litter: 6, green: 7, moss: 10, sand: 11, rock: 12 } as const;
interface Load { all: number;   best: number; chief: { q: number; k: number }[] }
const CHIEF = 7;
const takes = SMALL.map(name => {
  const W = WANTS[name]!, plant = PLANT[name as keyof typeof PLANT];
  return Math.min(1, patchMean(W) * W.n * det.whole((W.s ?? 1), 2) * Math.min(0.3, plant.reach * plant.reach));
});
const SQUARE_M = 8, WOOD_PAD_M = 26, ASKED_PAST_M = 24, CAUSES_OF_LAND = ['warmth', 'water', 'years', 'floraA', 'floraB', 'floraC', 'bank'] as const;
const unsalted = (h: Here) => 1 - 0.9 * smooth(0.1, 0.5, h.salt);
const HERB_NEEDS = {
  water: (W: (typeof WANTS)[string], h: Here) => bell((h.wet - W.wet[0]) / W.wet[1]),
  light: (W: (typeof WANTS)[string], light: number) => bell((light - W.light[0]) / W.light[1]),
  warmth: (W: (typeof WANTS)[string], h: Here) => bell((h.T + 0.1 * (h.swing - SWING) - W.T[0]) / W.T[1]),
  soil: (h: Here) => smooth(0, 0.2, h.soil),
  slope: (h: Here) => smooth(1.7, 0.8, det.hypot(h.gx, h.gy)),
  salt: (name: string, h: Here) => SALT.has(name) ? h.salt >= 0.08 : h.salt <= 0.35,
} as const;
export class Growth {
  readonly causes: Causes; private readonly s: Record<'rag' | 'fine' | 'flora' | 'home' | 'carpet', number>; private readonly stems = new Map<string, Stems<Fallen>>(); private readonly loads = new Map<string, Load>();
  readonly home?: Home;
  readonly landPlants: boolean;
  readonly alien: AlienLand | null;
  private readonly woodSpots = new WeakMap<Here, Spot>();
  constructor(readonly planet: Planet) {
    const p = planet.planet;
    this.landPlants = landPlantEra(p);
    this.alien = landOf(p.imagined, p, p.past?.star ?? 5772);
    if (p.past) this.home = homeOf(p.past, p.gravity, p.pressure);
    const of = (name: string) => stream(p.seed, `flora.${name}`) >>> 8;
    this.s = { rag: of('rag'), fine: of('fine'), flora: of('flora'), home: of('home'), carpet: of('carpet') };
    const { rag: s, flora: f } = this.s, rag = (x: number, y: number, k: number) => 0.3 * noise(x / 420, y / 420, k, s) + 0.1 * noise(x / 90, y / 90, k + 9, s);
    this.causes = new Causes(planet, (h, d, x, y, o) => { o[0] = (h.T + 0.32 * h.swing) / STEP_K + rag(x, y, 1); o[1] = Math.max(0, h.wet / STEP_WET + rag(x, y, 2) * smooth(0, 0.1, h.wet)); o[2] = Math.min(1.999, Math.max(0, det.log(h.age / AGES_OF_WOOD[0]) / det.log(3.27))); for (let k = 0; k < 3; k++) o[3 + k] = smooth(-0.05, 0.05, noise(d[0] * 5 + 40 * k, d[1] * 5, d[2] * 5, f)); }); }
  get sowing(): number { return this.s.carpet; }
  claimed(face: number, x: Metres, y: Metres, h: Here = this.causes.at(face, x, y)): UnitShare {
    return this.alien ? claim(this.alien, h, this.causes.dir(face, x, y)) : 0;
  }
  stays(face: number, x: number, y: number, id: number): boolean { return !this.alien || U(id, 78) >= this.claimed(face, x, y); }
  spot(face: number, x: number, y: number): Here & Spot {
    return this.finerSpot(this.causes.at(face, x, y));
  }
  private finerSpot(h: Here): Here & Spot {
    const { x, y } = h, s = this.s.fine, k = 1 - Math.min(1, Math.max(0, 1 - h.bank / 14));
    return Object.assign({ ...h }, { z: h.h, wet: sat(h.wet + (0.05 * noise(x / 9, y / 9, 6, s) + 0.06 * noise(x / 31, y / 31, 7, s)) * smooth(0.03, 0.2, h.wet) * k), soil: sat(h.soil + (0.18 * noise(x / 13, y / 13, 8, s) + 0.1 * noise(x / 3.7, y / 3.7, 9, s)) * smooth(0, 0.3, h.soil)) });
  }
  steps(face: number, x: number, y: number, h: Here = this.causes.at(face, x, y)): { step: Step; share: number }[] {
    if (!this.landPlants) return [];
    const [a, p] = between(h.warmth), [b, q] = between(h.water), [c, r] = between(h.years), out: { step: Step; share: number }[] = [], flora = [h.floraA, h.floraB, h.floraC];
    for (let i = 0; i < 64; i++) {
      const bit = (k: number) => i >> k & 1, has = (k: number, w: number) => bit(k) ? w : 1 - w, share = has(0, p) * has(1, q) * has(2, r) * has(3, flora[0]!) * has(4, flora[1]!) * has(5, flora[2]!);
      if (share > 1e-3) out.push({ step: { warm: a + bit(0), wet: Math.max(0, b + bit(1)), age: c + bit(2), flora: i >> 3 }, share });
    }
    return out;
  }
  open(h: Here): UnitShare {
    return h.whole * (1 - h.snow) * smooth(1.15, 0.6, det.hypot(h.gx, h.gy)) * smooth(0.04, 0.2, h.soil) * unsalted(h);
  }
  private land(face: number, step: Step): Country {
    const c = causeFor(step), seed = childOf(childOf(this.causes.seed, 'community', step.flora), 'stand', ((step.warm + 64) * 64 + step.wet) * 4 + step.age) >>> 8;
    const habitat = (x: Metres, y: Metres) => this.causes.forWood(face, x, y);
    const at = (x: Metres, y: Metres): Spot => {
      const h = habitat(x, y), kept = this.woodSpots.get(h);
      if (kept) return kept;
      const spot = this.finerSpot(h);
      this.woodSpots.set(h, spot);
      return spot;
    };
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
    return { cause: c, seed, cover: 1, at, bank: (x, y) => habitat(x, y).bank, base: 0, high: (x, y) => habitat(x, y).h, ice: () => 0,
      land: (x, y) => {
        const h = this.causes.forWood(face, x, y, takes);
        if (!h || h.bank < 0) return 0;
        const share = climate * (step.flora & 1 ? h.floraA : 1 - h.floraA)
          * (step.flora & 2 ? h.floraB : 1 - h.floraB) * (step.flora & 4 ? h.floraC : 1 - h.floraC);
        const open = this.open(h);
        return open < 0.02 ? 0 : open * share;
      } };
  }
  private reach(face: number, x0: number, y0: number, x1: number, y1: number): (step: Step) => Wanted | null {
    const nx = Math.ceil((x1 - x0) / SQUARE_M), ny = Math.ceil((y1 - y0) / SQUARE_M);
    const spans = Array.from({ length: nx * ny }, (_, k) => { const x = x0 + k % nx * SQUARE_M, y = y0 + Math.floor(k / nx) * SQUARE_M; return this.causes.span(face, x, y, x + SQUARE_M, y + SQUARE_M, CAUSES_OF_LAND); });
    return step => {
      const most = new Float64Array(nx * ny), away = new Uint8Array(nx * ny).fill(255), sides = [step.warm, step.wet, step.age];
      let a = nx, b = ny, c = -1, d = -1;
      spans.forEach(({ low, high }, k) => {
        if (high[6]! < 0) return;
        let share = 1.00001;
        for (let q = 0; q < 3; q++) share *= 1 - smooth(0.34, 0.66, Math.max(low[q]! - sides[q]!, sides[q]! - high[q]!) - 1e-5);
        for (let q = 0; q < 3; q++) share *= step.flora >> q & 1 ? high[3 + q]! : 1 - low[3 + q]!;
        if (share <= 0) return;
        most[k] = share; away[k] = 0; const i = k % nx, j = Math.floor(k / nx); a = Math.min(a, i); b = Math.min(b, j); c = Math.max(c, i); d = Math.max(d, j);
      });
      if (c < 0) return null;
      const pass = (from: number, by: number) => { for (let k = from; k >= 0 && k < nx * ny; k += by) { const i = k % nx, j = Math.floor(k / nx); for (const [p, q] of [[by, 0], [-by, by], [0, by], [by, by]] as const) { const m = i - p, n = j - q; if (m >= 0 && n >= 0 && m < nx && n < ny) away[k] = Math.min(away[k]!, away[n * nx + m]! + 1); } } };
      pass(0, 1); pass(nx * ny - 1, -1);
      const box = [x0 + a * SQUARE_M, y0 + b * SQUARE_M, x0 + (c + 1) * SQUARE_M, y0 + (d + 1) * SQUARE_M] as const;
      const at = (x: number, y: number) => Math.floor((y - y0) / SQUARE_M) * nx + Math.floor((x - x0) / SQUARE_M);
      return { box, most: (x, y) => most[at(x, y)] ?? 0, away: (x, y) => x >= x0 && y >= y0 && x < x0 + nx * SQUARE_M && y < y0 + ny * SQUARE_M ? (away[at(x, y)]! - 1) * SQUARE_M : Math.max(box[0] - x, x - box[2], box[1] - y, y - box[3]) };
    };
  }
  private *mixing(face: number, x0: number, y0: number, x1: number, y1: number, large: boolean, minimumBushM: number): Generator<undefined, { stems: Stem[]; fallen: Fallen[] }> {
    if (!this.landPlants) return { stems: [], fallen: [] };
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
      for (const s of W.stems) all.push({ s, of });
      fallen.push(...W.fallen);
    }
    yield;
    const G = 12, cells = new Map<number, { x: number; y: number; of: number; size: number; s: Stem }[]>(), size = (s: Stem) => s.S.H * det.pow(Math.min(1, s.age), 0.5);
    const cellOf = (i: number, j: number) => i * 0x100000 + j;
    if (here.size > 1) for (const { s, of } of all) if (!s.bush) {
      const k = cellOf(Math.floor(s.x / G), Math.floor(s.y / G)), l = cells.get(k), one = { x: s.x, y: s.y, of, size: size(s), s };
      if (l) l.push(one); else cells.set(k, [one]);
    }
    for (const l of cells.values()) l.sort((p, q) => q.size - p.size);
    const stands = ({ s, of }: { s: Stem; of: number }) => {
      const a = Math.floor(s.x / G), b = Math.floor(s.y / G), own = size(s);
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) for (const t of cells.get(cellOf(a + i, b + j)) ?? []) {
        if (t.size < own) break;
        if (t.of === of || t.size === own && t.s.id <= s.id) continue;
        const wide = s.bush ? 0.3 + t.s.S.D : Math.min(G, 0.42 * (s.R + t.s.R)), dx = t.x - s.x, dy = t.y - s.y;
        if (Math.abs(dx) < wide && Math.abs(dy) < wide && det.hypot(dx, dy) < wide) return false;
      }
      return true;
    };
    const real = (x: number, y: number, id: number) => U(id, 77) < this.causes.crowds(face, x, y) && this.stays(face, x, y, id);
    return { stems: all.filter(e => real(e.s.x, e.s.y, e.s.id) && (here.size < 2 || stands(e))).map(e => e.s), fallen: fallen.filter(f => real(f.x, f.y, f.id)) };
  }
  stand(face: number, large = false, minimumBushM = 0): Stems<Fallen> {
    const k = `${face},${large},${minimumBushM}`; let s = this.stems.get(k);
    const mixing = (x0: number, y0: number, x1: number, y1: number) => this.mixing(face, x0, y0, x1, y1, large, minimumBushM);
    if (!s) this.stems.set(k, s = new Stems<Fallen>((x0, y0, x1, y1) => atOnce(mixing(x0, y0, x1, y1)), standTileM(large), 14, mixing, STAND_CROWN_M));
    return s;
  }
  light(face: number, x: number, y: number): number { if (!this.landPlants) return 1; const s = this.stand(face), a = Math.floor(x - 0.5) + 0.5, b = Math.floor(y - 0.5) + 0.5, p = x - a, q = y - b; return mix(mix(s.light(a, b), s.light(a + 1, b), p), mix(s.light(a, b + 1), s.light(a + 1, b + 1), p), q); }
  thrive(name: string, h: Here, light: number, q = SMALL.indexOf(name)): number {
    const W = WANTS[name]!;
    if (!this.landPlants || !HERB_NEEDS.salt(name, h) || !SALT.has(name) && h.snow > 0.85) return 0;
    const k = HERB_NEEDS.water(W, h) * HERB_NEEDS.light(W, light) * HERB_NEEDS.warmth(W, h) * HERB_NEEDS.soil(h) * HERB_NEEDS.slope(h) * (1 - h.snow);
    if (k < 0.03) return 0;
    const s = this.s.home, home = smooth(-0.25, 0.55, noise(h.x / 270, h.y / 270, q * 1.7, s) + 0.4 * noise(h.x / 3100, h.y / 3100, q * 2.3 + 500, s));
    return (k - 0.03) / 0.97 * (0.06 + 0.94 * home);
  }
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
    const best = each.reduce((a, e) => Math.max(a, e.k), 0);
    const v = { best, all: each.reduce((a, e) => a + e.takes * won(e.k, best), 0), chief: each.map(({ q, k: c }) => ({ q, k: c, leaf: won(c, best) * WANTS[SMALL[q]!]!.n * meanOf(SMALL[q]!).leafM2 })).sort((a, b) => b.leaf - a.leaf || a.q - b.q).slice(0, CHIEF).map(({ q, k: c }) => ({ q, k: c })) };
    if (this.loads.size > 20000) this.loads.clear(); this.loads.set(k, v); return v;
  }
  private round(x: number, y: number): { i: number; j: number; w: number }[] { const i = Math.floor(x / 8), j = Math.floor(y / 8), p = x / 8 - i, q = y / 8 - j; return [{ i, j, w: (1 - p) * (1 - q) }, { i: i + 1, j, w: p * (1 - q) }, { i, j: j + 1, w: (1 - p) * q }, { i: i + 1, j: j + 1, w: p * q }]; }
  held(face: number, h: Here, light: number): (k: number) => number {
    const l = sat(light);
    let all = 0, best = 0;
    for (const { i, j, w } of this.round(h.x, h.y)) {
      if (w * l > 0) { const v = this.loadAt(face, i, j, 1); all += w * l * v.all; best += w * l * v.best; }
      if (w * (1 - l) > 0) { const v = this.loadAt(face, i, j, 0); all += w * (1 - l) * v.all; best += w * (1 - l) * v.best; }
    }
    const much = all > 0 ? 1.6 * h.grass * mix(0.45, 1, l) / all : 0; return k => much && k > 0 ? Math.min(1, won(k, best) * much) : 0;
  }
  patch(q: number, x: Metres, y: Metres): UnitShare {
    const W = WANTS[SMALL[q]!]!, s = this.s.carpet;
    return patchShare(W, q, x, y, s);
  }
  carpet(face: number, x: number, y: number, light: number, sample: number): { cover: number; sent: Vector3 } {
    const l = sat(light), by = new Map<number, number>(), sent: Vector3 = [0, 0, 0], held = this.held(face, this.causes.at(face, x, y), light); let leaf = 0;
    for (const { i, j, w } of this.round(x, y)) for (const [o, m] of [[1, l], [0, 1 - l]] as const) if (w * m > 0.01) for (const c of this.loadAt(face, i, j, o).chief) by.set(c.q, (by.get(c.q) ?? 0) + w * m * c.k);
    for (const [q, k] of by) { const W = WANTS[SMALL[q]!]!, m = meanOf(SMALL[q]!), shown = smooth(1.2 * W.patch, 0.4 * W.patch, sample), a = held(k) * W.n * det.whole((W.s ?? 1), 2) * m.leafM2 * (shown > 0 ? mix(patchMean(W), this.patch(q, x, y), shown) : patchMean(W)); leaf += a; for (let c = 0; c < 3; c++) sent[c]! += a * m.sent[c]!; }
    return leaf > 0 ? { cover: 1 - det.exp(-1.3 * leaf), sent: scale(sent, 1 / leaf) } : { cover: 0, sent };
  }
}

export const treesAt = (growth: Growth, face: number, h: Here): readonly Species[] => { if (!growth.landPlants) return []; const { home } = growth, own = growth.steps(face, h.x, h.y).map(({ step }) => companyOf(step, home)).flatMap(c => [...c.kinds, ...c.first ?? [], ...c.bushes ?? []]).map(k => TREES[k.name]!); return [...own, ...home ? [0, 1, 2].flatMap(layer => kindsNear(home, h.T, h.wet, layer).map(n => TREES[n]!)) : [], ...!home || kinOf(home) > 0.02 ? [...TALL_ONES, ...LOW_ONES] : []].filter((S, i, all) => all.indexOf(S) === i); };
export const treeGround = (h: Here) => ({ snow: 1 - h.snow, salt: unsalted(h), 'dry ground': h.whole });
export const herbNeeds = (name: string, h: Here, light: number) => { const W = WANTS[name]!; return { warmth: HERB_NEEDS.warmth(W, h), water: HERB_NEEDS.water(W, h), light: HERB_NEEDS.light(W, light), slope: HERB_NEEDS.slope(h), soil: HERB_NEEDS.soil(h), salt: Number(HERB_NEEDS.salt(name, h)), snow: 1 - h.snow }; };

export interface Level {
  high(x: Metres, y: Metres): Metres;
  deep(x: Metres, y: Metres): Metres;
}
const LOOSE = { much: 0.5 };
export const standTileM = (large: boolean): number => large ? 288 : 96;
export function thrown(name: string, band: number): { few: boolean; fat: number; per: number } {
  const dens = WANTS[name]!.n, few = dens < 1.5, f = BANDS[band]!.thin, fat = few || f === 1 || !MAT.has(name) ? 1 : f === 2 ? 1.42 : 1.9;
  return { few, fat, per: few ? dens * 1.5 : dens / (fat * fat) * 1.25 };
}
export function stands(name: string, deepM: number): boolean { return name === 'water-lily' ? deepM >= 0.15 && deepM <= WADES_M[name]! : deepM <= (WADES_M[name] ?? 0); }
export class Ground implements Living {
  readonly herbs = HERBS; readonly sheds = LEAVES; readonly autumn = 0; readonly sky = {};
  readonly view = { eye: [0, 0, 0] as Vector3, look: [1, 0, 0] as Vector3, fov: 60 };
  private readonly loose = new Map<string, Borne[]>();
  constructor(readonly of: Growth, readonly face: number, private readonly level: Level) {}
  *ready(box: readonly [number, number, number, number], { large = false, minimumBushM = 0, shade = false, padM = 0 } = {}): Generator<undefined, void> {
    const [x0, y0, x1, y1] = [box[0] - padM, box[1] - padM, box[2] + padM, box[3] + padM];
    yield* this.of.causes.ready(this.face, x0, y0, x1, y1);
    yield* this.of.stand(this.face, large, minimumBushM).ready(x0, y0, x1, y1);
    if (shade) yield* this.of.stand(this.face).readyLight(box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1);
  }
  *readyBorne(box: readonly [number, number, number, number]): Generator<undefined, void> {
    for (const t of this.trees(...box)) { yield* readyOnTree(t.stem.S, t.E); yield; }
    this.loose.set(box.join(), yield* freeing(this.land, LOOSE, ...box));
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
    if (!this.of.landPlants) return;
    const name = this.herbs[q]!, W = WANTS[name]!, { of, face } = this, f = BANDS[band]!.thin, { few, fat, per } = thrown(name, band), c = of.causes, s = of.sowing;
    let most = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]] as const) { const h = c.at(face, mix(x0, x1, a), mix(y0, y1, b)); most = Math.max(most, bell(Math.max(0, Math.abs(h.wet - W.wet[0]) - 0.15 - (h.bank < 40 ? 1 : 0)) / W.wet[1]) * bell(Math.max(0, Math.abs(h.T + 0.1 * (h.swing - SWING) - W.T[0]) - 1) / W.T[1])); }
    if (most < 0.02) return;
    for (const t of few ? clumps(s + 40, 600 + q * 3, per, 4.5, Math.max(0.25, W.patch * 0.14), x0, y0, x1, y1) : even(s + 41, 600 + q * 3 + f, per, x0, y0, x1, y1)) {
      const draw = U(t.id, 1), patch = of.patch(q, t.x, t.y), area = c.crowds(face, t.x, t.y);
      if (draw > patch * amount * area) continue;
      const p = of.spot(face, t.x, t.y); if (p.bank < -5) continue; const light = of.light(face, t.x, t.y), k = of.thrive(name, p, light, q);
      if (k <= 0 || draw > of.held(face, p, light)(k) * patch * amount * area || !of.stays(face, t.x, t.y, t.id)) continue;
      const deep = p.bank < 12 ? this.level.deep(t.x, t.y) : 0, lily = name === 'water-lily'; if (!stands(name, deep)) continue;
      const z = this.level.high(t.x, t.y) - (lily || !deep ? 0 : deep);
      yield { x: t.x, y: t.y, z: z - 0.004, up: unit([-p.gx * 0.45, -p.gy * 0.45, 1]), turn: TAU * U(t.id, 5), ...fat > 1 && { wide: fat * fat }, size: (W.s ?? 1) * det.exp(0.28 * (Math.sqrt(-2 * det.log(1 - U(t.id, 2))) * det.cos(TAU * U(t.id, 3)))) * (0.62 + 0.38 * smooth(0.05, 0.5, k)), form: t.id & 3, own: U(t.id, 4) };
    }
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> {
    if (!this.of.landPlants) return;
    if (!fine) { yield* onTrees(this.trees(x0, y0, x1, y1)); for (const s of this.loose.get([x0, y0, x1, y1].join()) ?? freed(this.land, LOOSE, x0, y0, x1, y1)) { const h = this.of.causes.at(this.face, s.at[0], s.at[1]); if (h.bank > 0 && U(Math.round(s.at[0] * 64) ^ Math.round(s.at[1] * 64) << 9, 3) < (0.08 + 0.92 * Math.max(smooth(0.6, 0.15, h.soil), smooth(0.25, 0.6, det.hypot(h.gx, h.gy)))) * this.of.causes.crowds(this.face, s.at[0], s.at[1])) yield s; } }
    else { const h = this.of.causes.at(this.face, (x0 + x1) / 2, (y0 + y1) / 2); if (h.salt > 0.05 && h.T > 20) yield* breathing({ ...this.land, water: 0 }, x0, y0, x1, y1); }
  }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> {
    // source: cause.ts litterMass, standing litter share thins in hot wet climates where leaves rot in months
    for (const l of litter(this.land, this.of.stand(this.face), 1, x0, y0, x1, y1, shedOf)) {
      if (l.own < 0.25 + 0.75 * litterMass(causeOf(this.of.causes.at(this.face, l.x, l.y))) && this.of.stays(this.face, l.x, l.y, Math.round(l.own * 0xffffff))) yield l;
    }
  }
  *logs(x0: number, y0: number, x1: number, y1: number): Iterable<Log> {
    for (const s of this.of.stand(this.face).fallen(x0, y0, x1, y1)) { const z = this.level.high(s.x, s.y); yield { x: s.x, y: s.y, z, turn: s.turn, species: s.S.name, log: { r: Math.round(1000 * s.r) / 1000, L: Math.round(100 * s.L) / 100, ground: [-0.5, -0.25, 0, 0.25, 0.5].map(t => Math.round(1000 * (this.level.high(s.x + det.cos(s.turn) * s.L * t, s.y + det.sin(s.turn) * s.L * t) - z)) / 1000), id: s.id } }; }
  }
  ground(x: number, y: number, sample: number, land?: Vector3): { z: number; sent: Vector3; way: number } {
    const h = this.of.spot(this.face, x, y), c = causeOf(h), n = noise(x / 2.3, y / 2.3, 1, 9) * (sample < 1.2 ? 1 : 0) + noise(x / 11, y / 11, 1, 10) * (sample < 6 ? 1 : 0) + noise(x / 75, y / 75, 1, 11), d = noise(x / 0.33, y / 0.33, 2, 12) * smooth(0.16, 0.08, sample), sl = det.hypot(h.gx, h.gy);
    const under = h.bank < 0 ? 0 : sat(1.3 - 1.5 * this.of.light(this.face, x, y)) * Math.min(1, litterMass(c)), soil = land ? lerp(land, earth(c), 0.75 * smooth(0.1, 0.5, h.soil)) : earth(c);
    let v = scale(soil, 1 + 0.16 * n + 0.1 * d);
    v = lerp(v, scale(lerp([0.115, 0.074, 0.042], [0.06, 0.042, 0.027], smooth(0.35, 0.75, h.wet)), 1 + 0.25 * d), under);
    const moss = this.of.landPlants ? 0.6 * smooth(0.55, 0.85, h.wet) * smooth(-0.1, 0.6, n * 0.5 + 0.35 * d + 0.4 * (h.wet - 0.5)) * smooth(18, 6, h.T) * smooth(-12, -4, h.T) : 0; let green = 0;
    v = lerp(v, [0.062, 0.088, 0.022], moss);
    if (h.bank > 0 && this.of.landPlants) {
      const open = this.of.light(this.face, x, y), carpet = this.of.carpet(this.face, x, y, open, sample), tuft = noise(x / 0.21, y / 0.21, 7, 21) * smooth(0.12, 0.05, sample) + 0.7 * noise(x / 0.8, y / 0.8, 8, 22) * smooth(0.5, 0.2, sample), gone = mix(0.45, 1, smooth(0.015, 0.07, sample));
      green = Math.min(0.97, carpet.cover * gone * (1 + 0.15 * tuft)); v = lerp(v, scale(carpet.sent, Math.max(0.4, 1 + 0.22 * tuft + 0.1 * n)), green);
    }
    const theirs = this.of.claimed(this.face, x, y, h); if (theirs > 0) { v = lerp(v, groundOf(this.of.alien!, h, this.of.causes.dir(this.face, x, y), sample), theirs); green *= 1 - theirs; }
    v = scale(v, 1 - 0.45 * smooth(3, 0, h.bank));
    const rock = smooth(0.84, 1, sl + 0.1 * n + 0.1 * d); if (rock > 0) v = lerp(v, rockTone(x, y, h.h, sample), rock);
    const snow = smooth(0.35, 0.65, h.snow + 0.12 * n * smooth(0.05, 0.3, h.snow)); if (snow > 0) v = lerp(v, [0.8, 0.82, 0.85], snow);
    const way = snow > 0.5 ? LIES.snow : rock > 0.5 ? LIES.rock : green > 0.5 ? LIES.green : moss * (1 - theirs) > 0.3 ? LIES.moss : under * (1 - theirs) > 0.5 ? LIES.litter : h.soil < 0.25 && h.wet < 0.25 || h.salt > 0.05 && h.h < 4 ? LIES.sand : LIES.soil;
    return { z: h.h, sent: v, way };
  }
}
const EASY = 0.35, ASIDE_M = 200, FEET_M = 0.6;
export const STEEP = 0.6;
export function slopeAt(g: Growth, d: Vector3, highM?: (d: Vector3, cellM: Metres) => Metres): number {
  const c = g.causes, f = faceOf([...d]), [x, y] = c.onFace(f.face, f.u, f.v);
  const h = c.at(f.face, x, y), wide = det.hypot(h.gx, h.gy);
  if (!highM) return wide;
  const at = (a: number, b: number) => highM(c.dir(f.face, x + a, y + b), FEET_M / 2);
  return Math.max(wide, det.hypot(at(FEET_M, 0) - at(-FEET_M, 0), at(0, FEET_M) - at(0, -FEET_M)) / (2 * FEET_M));
}
export function clearing(g: Growth, d: Vector3, high?: (d: Vector3, cellM: number) => number, roomM = 2.5, dryM = 3): Vector3 | null {
  const c = g.causes, f = faceOf([...d]); let [x, y] = c.onFace(f.face, f.u, f.v), aside = false;
  if (slopeAt(g, d) > EASY) for (let r = 8, n = 0; r <= ASIDE_M && !aside; r += 8) for (let k = 0, m = Math.ceil(0.8 * r / 8) + 5; k < m && !aside; k++, n++) { const a = 2 * Math.PI * k / m + r, px = x + r * det.cos(a), py = y + r * det.sin(a), h = c.at(f.face, px, py); if (h.bank >= dryM && h.h > 0 && det.hypot(h.gx, h.gy) <= EASY) { x = px; y = py; aside = true; } }
  const R = 25, stems = g.stand(f.face).in(x - R - 6, y - R - 6, x + R + 6, y + R + 6);
  const others = g.alien ? [...inTheWay(g.alien, c, f.face, x - R - 6, y - R - 6, x + R + 6, y + R + 6)] : [];
  let best: Vector3 | null = null, most = -Infinity;
  for (let k = 0; k < 220; k++) {
    const r = R * Math.sqrt(k / 220), a = k * 2.399963, px = x + r * det.cos(a), py = y + r * det.sin(a), h = c.at(f.face, px, py); if (h.bank < dryM) continue;
    let room = roomM; for (const s of stems) room = Math.min(room, det.hypot(s.x - px, s.y - py) - (s.bush ? s.R : 0.5 * s.S.D * Math.min(1, s.age)));
    for (const s of others) room = Math.min(room, det.hypot(s.x - px, s.y - py) - s.R);
    room -= 5 * Math.max(0, det.hypot(h.gx, h.gy) - EASY); if (room <= most + 1e-9) continue;
    const spot = k || aside ? c.dir(f.face, px, py) : d; room -= 5 * Math.max(0, slopeAt(g, spot, high) - Math.max(EASY, det.hypot(h.gx, h.gy)));
    if (room > most + 1e-9) { most = room; best = spot; if (room >= roomM) break; }
  }
  return best;
}
const grown = new BoundedMap<string, Growth>(2);
export function growthOf(p: Planet): Growth {
  const k = JSON.stringify([p.planet.age, p.planet.past, p.planet.imagined, keyOf(p.planet, p.radiusM)]); let g = grown.get(k);
  if (!g || g.planet.globe !== p.globe) grown.set(k, g = new Growth(p));
  return g;
}
