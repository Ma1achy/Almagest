import { kardashev as scaleOfPower } from '../../../shared/kardashev';
// source: cloud/other-peoples f08aa4ddc settlements/people.ts
import { readFileSync, readdirSync } from '../../../built/towns/node.ts';

type Metres = number;
type Metres2 = number;
type Kilograms = number;
type Nanometres = number;
type Celsius = number;
type Years = number;
type Watts = number;
type Degrees = number;
type UnitShare = number;

export const VERSION = 1;
export type Craft = 'earth' | 'wood' | 'stone' | 'brick' | 'lime' | 'glass' | 'iron' | 'concrete' | 'steel' | 'beyond';
export type Mover = 'foot' | 'pack' | 'cart' | 'barge' | 'train' | 'tram' | 'car' | 'lorry' | 'boat' | 'sail' | 'ship' | 'wing' | 'swim';
export interface Move { grade: number; hard: number; turn: Metres; width: Metres; speed: number; cost: number; medium: 'land' | 'water' | 'air' }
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
  v: number; id: string; base: string; seed: number;
  body: { height: Metres; mass: Kilograms; door: [Metres, Metres]; reach: Metres; step: Metres; limbs: number; plan: 'two' | 'radial' | 'none'; room: Metres2 };
  senses: { sight: number; smell: number; sound: number; touch: number; band: [Nanometres, Nanometres] };
  stands: { T: [Celsius, Celsius]; medium: 'air' | 'water'; solvent: string; plough: number };
  time: { now: Years; came: Years; age: Years; here: boolean; left?: Years };
  number: { dense: number; grow: number; house: number; town: number; rank: number };
  food: { grain: number; paddy: number; herd: number; garden: number; orchard: number; fish: number; brought: number; land: number; water: number };
  craft: Record<Craft, number>;
  carry: Mover[]; piece: number;
  power: Watts; lift: boolean;
  share: { enclosed: number; split: number; order: number; rich: number; war: number };
  sacred: { much: number; high: UnitShare; water: UnitShare; face: Degrees | null; dead: 'beside' | 'apart' | 'none' | 'grove' };
  habits?: Partial<Habits>;
}
export interface Habits { green: UnitShare; closed: UnitShare; yard: UnitShare; straight: UnitShare; hedge: UnitShare; curl: UnitShare; avenue: UnitShare; open: UnitShare }
const HASH = (s: number, k: number): number => { let h = Math.imul(s ^ (k * 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const habits = (p: People): Habits => ({
  green: p.habits?.green ?? HASH(p.seed, 1),
  closed: p.habits?.closed ?? HASH(p.seed, 2),
  yard: p.habits?.yard ?? HASH(p.seed, 3),
  straight: p.habits?.straight ?? HASH(p.seed, 4),
  hedge: p.habits?.hedge ?? HASH(p.seed, 5),
  curl: p.habits?.curl ?? HASH(p.seed, 6),
  avenue: p.habits?.avenue ?? HASH(p.seed, 7),
  open: p.habits?.open ?? HASH(p.seed, 8),
});
export const kardashev = (p: People, bodies: number): number => scaleOfPower(Math.max(1, p.power * bodies));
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
export function mixed(a: People, b: People, t: number, id: string, seed: number): People { const go = (x: unknown, y: unknown): unknown => typeof x === 'number' && typeof y === 'number' ? x + (y - x) * t : x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys({ ...x, ...y }).map(k => [k, go((x as never)[k] ?? (y as never)[k], (y as never)[k] ?? (x as never)[k])])) : Array.isArray(x) && Array.isArray(y) && x.every(v => typeof v === 'number') && x.length === y.length ? x.map((v, i) => v + (y[i] - v) * t) : t < 0.5 ? x : y; return { ...(go(a, b) as People), v: VERSION, id, seed }; }
