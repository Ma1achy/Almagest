import { broken } from '../../../../core/result';
// source: cloud/architecture 3d05d7467 architecture/way.ts
import RECORDS from './records.json';
import { readFileSync, readdirSync } from '../node.ts';
import { Rand, type Vector3 } from './buildings/solid.ts';
import type { Climate, Stores } from '../buildings/plot.ts';
import { CLIMES } from './buildings/kinds.ts';
import type { Shape } from './buildings/shape.ts';
import type { Roof } from './buildings/house/roof.ts';
import type { Post, Gallery, Dome } from './buildings/house/front.ts';
import type { Craft, Motif } from './buildings/craft.ts';
import type { Fill } from './buildings/house/open.ts';
export type { Vector3 };
export type PlanKind = 'house' | 'court' | 'round' | 'compound' | 'ring' | 'stack' | 'tent' | 'bent' | 'boat' | 'pod' | 'glass';
export interface Plan {
  kind: PlanKind; w: [number, number]; d: number; storeys: [number, number]; high: number; grow: number;
  raise: number; on: 'plinth' | 'posts' | 'podium' | 'water' | 'legs'; tiers: number; under: string;
  gableFront: boolean; even: number; bay: number; party: boolean; jut: number; yard: number; lit?: 'glass' | 'flats';
}
export interface WallRule {
  name: string; coat: string; t: number; lean: number; quoin: string; upFrom: number; upName: string; upCoat: string;
  foot: string; footHigh: number;
  frame: { post: number; bay: number; stud: number; close: boolean; brace: 'up' | 'down' | 'none'; wood: string };
  band: string; stripe: number; stripeOf: Vector3;
}
export interface RoofRule {
  form: Roof['form']; deg: number; cover: Roof['cover']; matter: string; eaves: number; verge: number; parapet: number;
  timber: string; sag: number; shape: Shape | null; gable: string; tiers: number; dormer: number; stacks: number; stackOf: string;
}
export interface OpenRule {
  head: 'flat' | 'seg' | 'round' | 'point'; w: number; h: number; sill: number; share: number;
  fill: Fill | 'lattice'; grid: [number, number]; frame: string; leaf: string; dress: string; back: number;
  rise: number; hood: 'none' | 'slab' | 'gable' | 'arc' | 'tiles' | 'black' | 'drip' | 'frame' | 'fan';
  hoodOf: string; shutters: boolean; strip: boolean;
  door: { w: number; h: number; head: 'flat' | 'seg' | 'round' | 'point'; fill: Fill; leaf: string };
}
export interface FrontRule {
  kind: 'none' | 'gallery' | 'portal' | 'stoop' | 'walk'; held?: boolean; around: boolean; depth: number; bay: number;
  floors: number; rail: Gallery['rail']; arch: Gallery['arch']; ownRoof: boolean; beam: string; post: Post;
  balcony: 'none' | 'bars' | 'cast' | 'wall' | 'box' | 'panel'; balFrom: number; balEvery: number; balDepth: number;
}
export type Place = 'cornice' | 'band' | 'frame' | 'panel' | 'dado' | 'gable' | 'screen' | 'parapet' | 'door' | 'bracket';
export interface Ornament { on: Place; craft: Craft; motif: Motif; cell: number; of: string[]; depth: number; from: number }
export interface CrownRule {
  dome: Dome | 'none'; high: number; name: string; ribs: number; drum: number; lights: number;
  tip: 'none' | 'spike' | 'balls' | 'lantern' | 'pot';
  tower: 'none' | 'steeple' | 'slim' | 'tiers' | 'gate' | 'curl' | 'square' | 'drum';
  up: number; many: number;
  home: 'none' | 'catcher' | 'kiosk' | 'comb' | 'cones' | 'tank' | 'panels' | 'green' | 'horn';
}
export interface Colour { wall: Vector3[]; wood: Vector3[]; accent: Vector3[]; alike: number }
type Any = Record<string, unknown>;
export interface Way {
  v: number; id: string; title: string; base: string; world: string; years: [number, number]; clime: string;
  stores: Partial<Stores>; craft: number; plan: Plan; wall: WallRule; roof: RoofRule; open: OpenRule;
  front: FrontRule; ornament: Ornament[]; crown: CrownRule; colour: Colour;
  poor: Any; rich: Any; halls?: Any; near: string[];
  words: Record<string, string>; cause: string; glance: string; care: string;
}
export const POOR_POST: Post = { cut: 'square', slender: 14, taper: 0, swell: 0, flute: 0, head: 'none', foot: 'stone', name: 'oak' };
export const PLAIN: Way = {
  v: 1, id: 'plain', title: 'plain', base: '', world: '', years: [1500, 1900], clime: 'shire', stores: {}, craft: 0.5,
  plan: {
    kind: 'house', w: [7, 14], d: 6, storeys: [1, 2], high: 2.7, grow: 0.95, raise: 0.2, on: 'plinth',
    tiers: 1, under: 'ashlar', gableFront: false, even: 0.5, bay: 2.6, party: false, jut: 0, yard: 0,
  },
  wall: {
    name: 'rubble', coat: '', t: 0.5, lean: 0, quoin: '', upFrom: 0, upName: '', upCoat: '', foot: '', footHigh: 0,
    frame: { post: 0.2, bay: 0, stud: 0.9, close: false, brace: 'up', wood: 'oak' }, band: '', stripe: 0, stripeOf: [1, 1, 1],
  },
  roof: {
    form: 'gable', deg: 42, cover: 'tile', matter: '', eaves: 0.35, verge: 0.2, parapet: 0.4, timber: 'oak',
    sag: 0.02, shape: null, gable: '', tiers: 1, dormer: 0, stacks: 0, stackOf: 'brick',
  },
  open: {
    head: 'flat', w: 0.9, h: 1.2, sill: 0.85, share: 0.8, fill: 'casement', grid: [2, 3], frame: 'wood', leaf: 'wood',
    dress: 'none', back: 0.12, rise: 0, hood: 'none', hoodOf: 'ashlar', shutters: false, strip: false,
    door: { w: 1, h: 2.05, head: 'flat', fill: 'door', leaf: 'wood' },
  },
  front: {
    kind: 'none', around: false, depth: 1.8, bay: 2.4, floors: 1, rail: 'none', arch: 'none', ownRoof: true, beam: 'wood',
    post: { cut: 'square', slender: 14, taper: 0, swell: 0, flute: 0, head: 'none', foot: 'stone', name: 'wood' },
    balcony: 'none', balFrom: 1, balEvery: 2, balDepth: 0.8,
  },
  ornament: [],
  crown: { dome: 'none', high: 1, name: 'lead', ribs: 0, drum: 0, lights: 8, tip: 'none', tower: 'none', up: 1.6, many: 1, home: 'none' },
  colour: { wall: [[0.62, 0.58, 0.48]], wood: [[0.13, 0.09, 0.06]], accent: [[0.2, 0.05, 0.03]], alike: 0.5 },
  poor: {}, rich: {}, near: [], words: {}, cause: '', glance: '', care: '',
};
export const kindOf = (name: string): string => name.split(/[*:]/)[0]!;
const isObj = (x: unknown): x is Any => !!x && typeof x === 'object' && !Array.isArray(x);
const nums = (x: unknown): x is number[] => Array.isArray(x) && x.length > 0 && x.every(v => typeof v === 'number');
export const copy = <T>(x: T): T => structuredClone(x);
export function over<T>(a: T, b: unknown): T {
  if (b === undefined) return copy(a);
  if (!isObj(a) || !isObj(b)) return copy(b) as T;
  const o = copy(a) as Any;
  for (const k of Object.keys(b)) o[k] = k in o ? over(o[k], b[k]) : copy(b[k]);
  return o as T;
}
export function slide<T>(a: T, b: T, t: number, r: { u(): number }, key = ''): T {
  if (typeof a === 'number' && typeof b === 'number') return (a + (b - a) * t) as T;
  if (nums(a) && nums(b) && a.length === b.length) return a.map((v, i) => v + (b[i]! - v) * t) as T;
  if (isObj(a) && isObj(b)) {
    const o: Any = {}, whole = r.u() < t;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[k], y = b[k], num = typeof x === 'number' && typeof y === 'number';
      o[k] = x === undefined || y === undefined ? copy(whole ? y : x)
        : num || nums(x) || isObj(x) && isObj(y) ? slide(x, y, t, r, k) : copy(whole ? y : x);
      if (o[k] === undefined) delete o[k];
    }
    return o as T;
  }
  void key; return copy(r.u() < t ? b : a);
}
export type Part = 'plan' | 'wall' | 'roof' | 'open' | 'front' | 'ornament' | 'crown' | 'colour';
export const PARTS: Part[] = ['plan', 'wall', 'roof', 'open', 'front', 'ornament', 'crown', 'colour'];
function setPart(o: Way, part: Part, b: Way): void {
  switch (part) {
    case 'plan': o.plan = copy(b.plan); break;
    case 'wall': o.wall = copy(b.wall); break;
    case 'roof': o.roof = copy(b.roof); break;
    case 'open': o.open = copy(b.open); break;
    case 'front': o.front = copy(b.front); break;
    case 'ornament': o.ornament = copy(b.ornament); break;
    case 'crown': o.crown = copy(b.crown); break;
    case 'colour': o.colour = copy(b.colour); break;
  }
}
function slidePart(w: Way, p: Exclude<Part, 'ornament'>, b: Way, t: number, r: { u(): number }): void {
  switch (p) {
    case 'plan': w.plan = slide(w.plan, b.plan, t, r); break;
    case 'wall': w.wall = slide(w.wall, b.wall, t, r); break;
    case 'roof': w.roof = slide(w.roof, b.roof, t, r); break;
    case 'open': w.open = slide(w.open, b.open, t, r); break;
    case 'front': w.front = slide(w.front, b.front, t, r); break;
    case 'crown': w.crown = slide(w.crown, b.crown, t, r); break;
    case 'colour': w.colour = slide(w.colour, b.colour, t, r); break;
  }
}
export function mixWays(a: Way, b: Way, t: number, seed: number): Way {
  const r = new Rand(seed ^ 0x3a7f), o = copy(a);
  for (const p of PARTS) if (p !== 'ornament') slidePart(o, p, b, t, r);
  o.ornament = [...a.ornament.filter(() => r.u() > t), ...b.ornament.filter(() => r.u() < t)];
  o.craft = a.craft + (b.craft - a.craft) * t;
  o.poor = r.u() < t ? copy(b.poor) : copy(a.poor);
  o.rich = r.u() < t ? copy(b.rich) : copy(a.rich);
  for (const x of [o.poor, o.rich]) for (const p of ['roof', 'wall', 'open', 'front']) if (x[p]) delete x[p];
  o.id = `${a.id}~${b.id}`;
  o.title = `${a.title} and ${b.title}, ${Math.round(t * 100)} %`;
  return fit(o).way;
}
export function lend(a: Way, part: Part, b: Way): Way {
  const o = copy(a);
  setPart(o, part, b);
  delete o.poor[part]; if (b.poor[part]) o.poor[part] = copy(b.poor[part]);
  delete o.rich[part]; if (b.rich[part]) o.rich[part] = copy(b.rich[part]);
  o.id = `${a.id}+${part}:${b.id}`;
  o.title = `${a.title} with the ${part} of ${b.title}`;
  return fit(o).way;
}
const LOW: Record<string, [number, number]> = {
  thatch: [40, 62], straw: [28, 75], shingle: [22, 75], slate: [24, 75], stoneslate: [38, 58], tile: [28, 75],
  pantile: [16, 45], barrel: [16, 50], tin: [5, 60], seam: [4, 80], lead: [3, 60], boards: [18, 65],
  glasspane: [4, 60], solar: [8, 60], plain: [0, 60], earth: [0, 5],
};
const MOST: Record<string, number> = {
  mudbrick: 6, mud: 5, pellet: 2, mat: 1, reed: 1, planks: 3, boards: 3, logs: 2,
  rubble: 5, fieldstone: 4, coral: 4, icewall: 1, printed: 3, sod: 1, hollowbrick: 5,
};
const CLOTH = new Set(['felt', 'haircloth', 'hide', 'canvas', 'membrane']);
export function fit(w0: Way): { way: Way; why: string[] } {
  const w = copy(w0), why: string[] = [], c = climeOf(w), R = w.roof, W = w.wall, O = w.open;
  const set = (cond: boolean, f: () => void, s: string) => { if (cond) { f(); why.push(s); } };
  if (R.form !== 'flat' && R.form !== 'none') {
    const [lo, hi] = LOW[R.cover] ?? [20, 60];
    set(R.deg < lo, () => { R.deg = lo; }, `${R.cover} leaks below ${lo} degrees`);
    set(R.deg > hi, () => { R.deg = hi; }, `${R.cover} slides off above ${hi} degrees`);
    set(R.cover === 'earth', () => { R.cover = 'pantile'; R.deg = Math.max(20, R.deg); }, 'earth washes off a slope');
    set(!!R.shape && R.cover === 'thatch' && R.shape.curve > 0.45, () => { R.shape!.curve = 0.45; }, 'thatch at the eaves must stay steep');
    set(c.snow > 2 && R.deg < 38, () => { R.deg = 45; }, 'snow must slide');
  } else {
    set(c.rain > 1.2 && ['earth', 'plain'].includes(R.cover) && ['mudbrick', 'mud', 'pellet'].includes(W.name), () => {
      R.form = 'hip'; R.cover = 'straw'; R.deg = 42; R.eaves = 0.9; R.parapet = 0;
    }, 'mud under a flat roof does not outlast the rain');
  }
  const wn = kindOf(W.name), mud = ['mudbrick', 'mud', 'pellet', 'printed'].includes(wn), most = MOST[wn];
  set(mud && c.rain > 0.6 && R.form !== 'flat' && R.eaves < 0.6, () => { R.eaves = 0.8; }, 'eaves keep the rain off earth walls');
  set(!!most && w.plan.storeys[1] > most, () => { w.plan.storeys = [Math.min(w.plan.storeys[0], most!), most!]; }, `${W.name}: no more than ${most} floors`);
  const need = CLOTH.has(wn) || W.frame.bay || ['planks', 'boards', 'mat', 'steel', 'plate', 'icewall'].includes(wn) ? 0.05
    : ['concrete', 'glulam', 'iron'].includes(wn) ? 0.16 : wn === 'logs' ? 0.22 : 0.19 + 0.045 * w.plan.storeys[1] * (mud ? 2.2 : 1);
  set(W.t < need, () => { W.t = need; }, `wall ${need.toFixed(2)} m thick for its height`);
  set(W.t > 1.4, () => { W.t = 1.4; }, 'no thicker than 1.4 m');
  const masonry = !W.frame.bay && !['planks', 'boards', 'logs', 'mat', 'reed', 'concrete', 'glulam', 'steel', 'plate', 'iron'].includes(wn);
  set(masonry && O.head === 'flat' && O.w > 1.7 && !O.strip, () => { O.w = 1.7; }, 'a stone lintel spans 1.7 m');
  set(masonry && O.strip, () => { O.strip = false; O.w = Math.min(1.7, O.w); }, 'bearing walls cannot have windows from end to end');
  set(O.w > w.plan.bay * 0.86, () => { O.w = w.plan.bay * 0.86; }, 'windows narrower than their bay');
  w.plan.storeys = [Math.max(1, Math.round(w.plan.storeys[0])), Math.max(1, Math.round(w.plan.storeys[1]))];
  w.plan.tiers = Math.round(w.plan.tiers); R.tiers = Math.max(1, Math.round(R.tiers)); R.stacks = Math.round(R.stacks);
  W.stripe = Math.round(W.stripe); w.front.floors = Math.max(1, Math.round(w.front.floors));
  w.front.balEvery = Math.round(w.front.balEvery); w.front.balFrom = Math.round(w.front.balFrom);
  O.grid = [Math.max(1, Math.round(O.grid[0])), Math.max(1, Math.round(O.grid[1]))];
  w.crown.ribs = Math.round(w.crown.ribs); w.crown.lights = Math.round(w.crown.lights); w.crown.many = Math.round(w.crown.many);
  w.front.post.flute = Math.round(w.front.post.flute); W.upFrom = Math.round(W.upFrom);
  set(W.upFrom > 0 && !W.upName, () => { W.upFrom = 0; }, 'no upper wall named');
  set(w.plan.jut > 0.05 && masonry && !W.upFrom, () => { w.plan.jut = 0; }, 'masonry does not step out over the street');
  if (R.shape && R.form !== 'flat') R.form = R.shape.form === 'gable' ? 'gable' : 'hip';
  return { way: w, why };
}
export const climeOf = (w: Way): Climate => CLIMES[w.clime] ?? CLIMES.shire!;
Object.assign(CLIMES, {
  plateau: { warm: 15, cold: -4, rain: 0.42, snow: 0.6, gale: 32, from: 3, sun: 0.65, lat: 30 },
  steppe: { warm: 19, cold: -20, rain: 0.28, snow: 0.6, gale: 34, from: 3, sun: 0.6, lat: 47 },
  arctic: { warm: 5, cold: -30, rain: 0.2, snow: 1, gale: 38, from: 3, sun: 0.35, lat: 70 },
  monsoon: { warm: 30, cold: 18, rain: 1.6, snow: 0, gale: 36, from: 4, sun: 0.55, lat: 22 },
  savanna: { warm: 32, cold: 24, rain: 0.8, snow: 0, gale: 28, from: 1, sun: 0.65, lat: 12 },
  isles: { warm: 26, cold: 11, rain: 0.45, snow: 0, gale: 38, from: 1.5, sun: 0.65, lat: 37 },
  northplain: { warm: 27, cold: -4, rain: 0.6, snow: 0.4, gale: 26, from: 2, sun: 0.55, lat: 40 },
  moon: { warm: 110, cold: -170, rain: 0, snow: 0, gale: 0.1, from: 0, sun: 1, lat: 20 },
} satisfies Record<string, Climate>);
const FROM: Record<string, [keyof Stores, string]> = {
  rubble: ['rubble', 'fieldstone'], fieldstone: ['rubble', ''], ashlar: ['ashlar', 'rubble'], granite: ['ashlar', 'rubble'],
  marble: ['ashlar', 'rubble'], sandstone: ['ashlar', 'rubble'], basalt: ['rubble', ''], coral: ['rubble', ''],
  brick: ['clay', ''], flatbrick: ['clay', ''], yellowbrick: ['clay', ''], greybrick: ['clay', ''],
  mudbrick: ['clay', ''], pellet: ['clay', ''], mud: ['clay', ''], planks: ['timber', ''],
  boards: ['timber', ''], logs: ['timber', ''], frame: ['timber', ''], thatch: ['reed', ''],
  straw: ['reed', ''], shingle: ['timber', ''], slate: ['slate', ''], tile: ['clay', ''], pantile: ['clay', ''], barrel: ['clay', ''],
};
export const storesOf = (w: Way): Stores => ({
  rubble: 0.4, ashlar: 0.1, clay: 0.4, timber: 0.4, reed: 0.3, slate: 0.05, lime: 0.4, iron: 0.3, steel: 0, glass: 0.5, ...w.stores,
});
export function moveTo(w0: Way, clime: string, stores: Partial<Stores>): { way: Way; why: string[] } {
  const w = copy(w0), a = climeOf(w0), b = CLIMES[clime]!, s = { ...storesOf(w0), ...stores }, why: string[] = [];
  w.clime = clime; w.stores = { ...w.stores, ...stores }; w.id += '@' + clime; w.title += `, moved to ${clime}`;
  const R = w.roof, W = w.wall, O = w.open;
  const bestWall = (): string => {
    const v: [string, number][] = [
      ['rubble', s.rubble], ['brick', s.clay * (w.craft > 0.5 ? 1 : 0.3)],
      ['mudbrick', b.rain < 0.6 ? s.clay + 0.2 : 0], ['logs', b.cold < -5 ? s.timber : 0], ['planks', s.timber * 0.9],
    ];
    return v.reduce((p, q) => q[1] > p[1] ? q : p)[0];
  };
  const f = FROM[kindOf(W.name)];
  if (f && (stores[f[0]] ?? 1) < 0.15) {
    const n = bestWall(); why.push(`no ${W.name} to be had: walls of ${n}`); W.name = n; W.quoin = '';
    if (['logs', 'planks', 'boards'].includes(n)) { W.coat = ''; W.t = n === 'logs' ? 0.24 : 0.1; W.lean = 0; O.head = 'flat'; O.door.head = 'flat'; }
  }
  if (W.frame.bay && s.timber < 0.2) { W.frame.bay = 0; W.name = bestWall(); why.push('no timber for frames'); }
  const cf = FROM[R.cover];
  if (R.form !== 'flat' && cf && (stores[cf[0]] ?? 1) < 0.15) {
    const o: [Roof['cover'], number][] = [['shingle', s.timber], ['straw', s.reed], ['pantile', s.clay], ['slate', s.slate]];
    const n = o.reduce((p, q) => q[1] > p[1] ? q : p)[0];
    why.push(`roof of ${n}, for want of ${R.cover}`); R.cover = n; R.matter = '';
  }
  if (R.form === 'flat' && (b.rain > 0.75 || b.snow > 1.2)) {
    R.form = b.gale > 38 || b.rain > 1.4 ? 'hip' : 'gable';
    const o: [Roof['cover'], number][] = [
      ['shingle', s.timber], ['straw', s.reed], ['pantile', s.clay * (b.snow < 1 ? 1 : 0)], ['tile', s.clay], ['slate', s.slate * 1.5],
    ];
    R.cover = o.reduce((p, q) => q[1] > p[1] ? q : p)[0]; R.matter = ''; R.deg = b.snow > 1.2 ? 48 : 34; R.parapet = 0;
    why.push(`${b.rain} m of rain, ${b.snow} kN/m2 of snow: the flat roof gets a pitched one`);
  } else if (R.form !== 'flat') {
    const d = 10 * (Math.min(2, b.snow) - Math.min(2, a.snow)) / 1.5 + 6 * (Math.min(1.8, b.rain) - Math.min(1.8, a.rain));
    if (Math.abs(d) > 1) { R.deg += d; why.push(`pitch ${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(0)} degrees`); }
  }
  if (b.rain > 1.3 && b.warm > 25 && R.form !== 'flat') {
    R.eaves = Math.max(R.eaves, 1.0); why.push('wide eaves against rain and sun');
    if (w.plan.on === 'plinth' && w.plan.raise < 0.8) { w.plan.raise = 0.9; why.push('floor lifted off the wet'); }
  }
  if (b.gale > 40) { R.eaves = Math.min(R.eaves, 0.2); why.push('tight eaves in gales'); }
  const cold = Math.max(0, a.cold - b.cold) / 20, hot = Math.max(0, b.warm - a.warm) / 14;
  O.share *= 1 - 0.35 * Math.min(1, cold) - (b.rain < 0.5 ? 0.45 * Math.min(1, hot) : -0.2 * Math.min(1, hot));
  O.w *= 1 - 0.2 * Math.min(1, cold);
  if (cold > 0.3) {
    R.stacks = Math.max(1, R.stacks); if (O.fill === 'lattice' || O.fill === 'void') O.fill = 'casement'; W.t *= 1.15;
    why.push('smaller glazed windows, a hearth, thicker walls against frost');
    w.crown.home = w.crown.home === 'catcher' ? 'none' : w.crown.home;
  }
  if (hot > 0.4 && b.rain < 0.5) { O.shutters = true; W.t *= 1.2; why.push('few openings and thick walls against heat'); }
  const q = fit(w); return { way: q.way, why: [...why, ...q.why] };
}
export function drift(w0: Way, years: number, seed: number, near: Way[]): { way: Way; why: string[]; steps: Way[] } {
  let w = copy(w0); const why: string[] = [], steps: Way[] = [], n = Math.floor(years / 100);
  for (let i = 0; i < n; i++) {
    const r = new Rand((seed ^ 0x51ed) + 7919 * i), y = w0.years[1] + 100 * (i + 1);
    w.craft = Math.min(1.1, w.craft + 0.10 + 0.08 * r.u());
    w.plan.storeys = [w.plan.storeys[0] + (r.u() < 0.45 ? 1 : 0), w.plan.storeys[1] + (r.u() < 0.6 ? 1 : 0)];
    w.open.w *= 1 + 0.12 * r.u(); w.open.h *= 1 + 0.10 * r.u(); w.open.share = Math.min(1, w.open.share * 1.15);
    w.plan.high *= 1 + 0.05 * r.u(); w.plan.even = Math.min(1, w.plan.even + 0.15); w.wall.t *= 0.93;
    why.push(`${y}: taller, more and larger windows, thinner walls`);
    if (near.length) for (let g = 0; g < 2; g++) {
      const b = near[Math.floor(r.u() * near.length)]!;
      const p = (['roof', 'open', 'front', 'ornament', 'colour', 'crown'] as Part[])[Math.floor(r.u() * 6)]!;
      const whole = r.u() < 0.4, t = whole ? 1 : 0.25 + 0.3 * r.u();
      if (p === 'ornament') {
        const o = b.ornament[Math.floor(r.u() * b.ornament.length)];
        if (o) w.ornament = [...w.ornament.filter(q => q.on !== o.on), copy(o)];
      } else slidePart(w, p, b, t, r);
      why.push(`${y}: ${p} ${whole ? 'taken whole' : 'learnt in part'} from ${b.title}`);
    }
    if (w.craft > 0.6 && ['thatch', 'straw'].includes(w.roof.cover) && r.u() < 0.7) {
      w.roof.cover = 'tile'; w.roof.matter = ''; why.push(`${y}: fire law, tile for thatch`);
    }
    if (w.craft > 0.75 && w.open.fill === 'shutter' && r.u() < 0.8) {
      w.open.fill = 'casement'; w.open.shutters = true; why.push(`${y}: glass behind the shutters`);
    }
    for (const o of w.ornament) {
      o.cell *= 0.85 + 0.3 * r.u(); o.motif.bend = Math.max(0, Math.min(1, o.motif.bend + 0.3 * (r.u() - 0.5)));
    }
    const q = fit(w); w = q.way; w.years = [y - 50, y + 50]; w.title = `${w0.title}, ${100 * (i + 1)} years on`;
    steps.push(copy(w)); why.push(...q.why.map(s => `${y}: ${s}`));
  }
  return { way: w, why, steps };
}
export function forWealth(w: Way, wealth: number): Way {
  const k = Math.abs(wealth - 0.5) * 2, o = wealth < 0.5 ? w.poor : w.rich;
  if (k < 0.05 || !Object.keys(o).length) return copy(w);
  const full = over(w, o), r = { u: () => (k > 0.35 ? 0 : 1) };
  return slide(w, full, k, r);
}
let ALL: Record<string, Way> | null = null;
export function ways(): Record<string, Way> {
  if (!ALL) {
    const styles: Record<string, Way> = Object.create(null);
    const files = Object.entries(RECORDS).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    for (const [, record] of files) styles[record.id] = over(PLAIN, record);
    ALL = styles;
  }
  return ALL;
}
export const way = (id: string): Way => { const w = ways()[id]; if (!w) broken('no way ' + id); return copy(w); };
void readFileSync; void readdirSync;
