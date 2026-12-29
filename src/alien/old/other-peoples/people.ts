// @ts-nocheck
// The old makers' own text (cloud/other-peoples f08aa4ddc, photoreal/tools/objects/settlements/people.ts): only where it imports from is changed, and what a line of its own says. Do not edit; ask it from outside.
// The record of a people: what they are and can do, as numbers. It names no style and no age. Settlements, buildings, other peoples and builders in space all read this one file.
// Units: metres, kilograms, years, watts, degrees C, shares 0..1. "craft" numbers are continuous: 0 cannot, 1 as well as people of 2000 could, more than 1 beyond that.
import { readFileSync, readdirSync } from '../../../made/old/node.ts';

export const VERSION = 1;
export type Craft = 'earth' | 'wood' | 'stone' | 'brick' | 'lime' | 'glass' | 'iron' | 'concrete' | 'steel' | 'beyond';
/** How a load or a body gets along. Grades are rise over run; `turn` the tightest curve, m; `cost` effort for a tonne moved a kilometre on its own good level way (a person on foot = 1 for their own weight). */
export type Mover = 'foot' | 'pack' | 'cart' | 'barge' | 'train' | 'tram' | 'car' | 'lorry' | 'boat' | 'sail' | 'ship' | 'wing' | 'swim';
export interface Move { grade: number; hard: number; turn: number; width: number; speed: number; cost: number; medium: 'land' | 'water' | 'air' }
/** Engineering limits; sources in docs/objects/settlements.md, table "Ways". `grade` is what a good way is laid to, `hard` the steepest used at all. */
export const MOVERS: Record<Mover, Move> = {
  foot: { grade: 0.12, hard: 0.60, turn: 0.5, width: 0.9, speed: 1.4, cost: 1, medium: 'land' },
  pack: { grade: 0.12, hard: 0.35, turn: 2, width: 1.6, speed: 1.2, cost: 0.55, medium: 'land' },
  cart: { grade: 0.05, hard: 0.14, turn: 6, width: 3.2, speed: 1.0, cost: 0.20, medium: 'land' },
  barge: { grade: 0, hard: 0, turn: 45, width: 12, speed: 0.9, cost: 0.012, medium: 'water' },
  train: { grade: 0.010, hard: 0.025, turn: 400, width: 9, speed: 18, cost: 0.010, medium: 'land' },
  tram: { grade: 0.04, hard: 0.09, turn: 20, width: 6, speed: 7, cost: 0.05, medium: 'land' },
  car: { grade: 0.06, hard: 0.17, turn: 25, width: 6.5, speed: 14, cost: 0.06, medium: 'land' },
  lorry: { grade: 0.04, hard: 0.10, turn: 90, width: 7.3, speed: 20, cost: 0.03, medium: 'land' },
  boat: { grade: 0, hard: 0, turn: 6, width: 3, speed: 1.5, cost: 0.05, medium: 'water' },
  sail: { grade: 0, hard: 0, turn: 60, width: 60, speed: 2.5, cost: 0.006, medium: 'water' },
  ship: { grade: 0, hard: 0, turn: 900, width: 220, speed: 8, cost: 0.0008, medium: 'water' },
  wing: { grade: 9, hard: 9, turn: 3, width: 0, speed: 9, cost: 1.4, medium: 'air' },
  swim: { grade: 0, hard: 0, turn: 1, width: 0, speed: 1.2, cost: 0.6, medium: 'water' },
};
export interface People {
  v: number; id: string; /** One line: what the record is a good base for. */ base: string; seed: number;
  body: { /** standing, m */ height: number; mass: number; /** clear way one body needs: width, height, m */ door: [number, number]; /** highest easy reach, m */ reach: number; /** rise of a step; 0: cannot use steps */ step: number; limbs: number; /** 'two' two-sided, 'radial', 'none' no fixed shape */ plan: 'two' | 'radial' | 'none'; /** floor one body needs to live in when poor, m2 */ room: number };
  senses: { /** weight of each sense in finding the way, sum near 1 */ sight: number; smell: number; sound: number; touch: number; /** light they see, nm */ band: [number, number] };
  stands: { /** open air they live in without help, year's mean, C */ T: [number, number]; medium: 'air' | 'water'; solvent: string; /** steepest ground they farm without terraces */ plough: number };
  time: { /** the year of the record */ now: number; /** year the first of them settled here */ came: number; /** years from parent to child */ age: number; /** false: they are gone; what stands has had no repair since `left` */ here: boolean; left?: number };
  number: { /** bodies a km2 on the best land when full */ dense: number; /** natural growth a year when land is free */ grow: number; /** in one household */ house: number; /** share that lives in towns over 5000 */ town: number; /** how steeply town sizes fall with rank; 1 is the usual law */ rank: number };
  food: { /** shares of what is eaten, sum 1 */ grain: number; paddy: number; herd: number; garden: number; orchard: number; fish: number; brought: number; /** land one body needs to live, ha, on good land */ land: number; /** 0 none, 1 all fields can be watered by hand-made streams */ water: number };
  craft: Record<Craft, number>;
  carry: Mover[]; /** heaviest single piece moved a day's way, t */ piece: number;
  /** power used for each body beside food, W */ power: number; /** height people will climb without a lift, m; with lifts limited by craft.steel */ lift: boolean;
  share: { /** 0 one large open field in strips, 1 every holding ringed and apart */ enclosed: number; /** 0 whole to one heir, 1 split evenly */ split: number; /** 0 each for themselves, 1 one will lays out everything */ order: number; /** share held by the richest tenth */ rich: number; /** how likely war is felt in a lifetime */ war: number };
  sacred: { /** share of yearly work given to it */ much: number; /** preferred ground: height 0..1, water 0..1 */ high: number; water: number; /** bearing buildings for it face, degrees from east, null none */ face: number | null; /** where the dead lie: beside it, apart, none */ dead: 'beside' | 'apart' | 'none' };
  /** Chosen things with no other cause, drawn from the seed when left out. */ habits?: Partial<Habits>;
}
/** Choices that differ between peoples of the same needs. All 0..1 unless said. */
export interface Habits { /** homes face a shared green 1, or stand along the way 0 */ green: number; /** street walls closed 1, houses apart 0 */ closed: number; /** life turned in to a yard 1, out to the street 0 */ yard: number; /** love of straight lines */ straight: number; /** hedge 1, wall 0 where both could be had */ hedge: number; /** strips curve like a reversed S: turn of the team, 0..1 */ curl: number; /** planted trees along ways */ avenue: number; /** share of ground left open inside towns */ open: number }
const HASH = (s: number, k: number): number => { let h = Math.imul(s ^ (k * 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const NAMES: (keyof Habits)[] = ['green', 'closed', 'yard', 'straight', 'hedge', 'curl', 'avenue', 'open'];
/** Habits of a people: what the record fixes, the rest from its seed. */
export const habits = (p: People): Habits => Object.fromEntries(NAMES.map((n, i) => [n, p.habits?.[n] ?? HASH(p.seed, i + 1)])) as unknown as Habits;
/** Kardashev number of so many bodies: (log10 W - 6) / 10. */
export const kardashev = (p: People, bodies: number): number => (Math.log10(Math.max(1, p.power * bodies)) - 6) / 10;
/** What is wrong with a record; empty when it holds together. The generator throws away what does not pass. */
export function faults(p: People): string[] {
  const e: string[] = [], one = (n: string, v: number, a: number, b: number) => { if (!(v >= a && v <= b)) e.push(`${n} = ${v}, wanted ${a}..${b}`); }, f = p.food;
  if (p.v !== VERSION) e.push(`version ${p.v}`); one('food shares', f.grain + f.paddy + f.herd + f.garden + f.orchard + f.fish + f.brought, 0.99, 1.01); one('senses', p.senses.sight + p.senses.smell + p.senses.sound + p.senses.touch, 0.99, 1.01);
  for (const [k, v] of Object.entries(p.craft)) one(`craft.${k}`, v, 0, 5); for (const [k, v] of Object.entries(p.share)) one(`share.${k}`, v, 0, 1); for (const k of ['town'] as const) one(`number.${k}`, p.number[k], 0, 1);
  one('body.height', p.body.height, 0.01, 60); one('door over body', p.body.door[1] / p.body.height, 0.2, 3); if (p.craft.steel > p.craft.iron + 0.3) e.push('steel without iron'); if (p.craft.concrete > 0.5 && p.craft.lime < 0.3) e.push('concrete without lime');
  if (p.lift && p.craft.steel < 0.2) e.push('lifts without steel'); if (p.carry.includes('train') && p.craft.iron < 0.4) e.push('trains without iron'); if (p.time.came > p.time.now) e.push('came after now'); for (const c of p.carry) if (!(c in MOVERS)) e.push(`mover ${c}`); if (p.food.brought > 0.3 && !p.carry.some(c => MOVERS[c].cost < 0.02)) e.push('food brought from afar with no cheap carrier'); return e;
}
const DIR = `${import.meta.dirname}/records`;
export const people = (id: string): People => JSON.parse(readFileSync(`${DIR}/${id}.json`, 'utf8')) as People;
export const all = (): People[] => readdirSync(DIR).filter(f => f.endsWith('.json') && f !== 'index.json').sort().map(f => people(f.slice(0, -5)));
/** A record between two others: numbers mixed, lists and words from the nearer. The same rule for every kind of record. */
export function mixed(a: People, b: People, t: number, id: string, seed: number): People { const go = (x: unknown, y: unknown): unknown => typeof x === 'number' && typeof y === 'number' ? x + (y - x) * t : x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys({ ...x, ...y }).map(k => [k, go((x as never)[k] ?? (y as never)[k], (y as never)[k] ?? (x as never)[k])])) : Array.isArray(x) && Array.isArray(y) && x.every(v => typeof v === 'number') && x.length === y.length ? x.map((v, i) => v + (y[i] - v) * t) : t < 0.5 ? x : y; return { ...(go(a, b) as People), v: VERSION, id, seed }; }
