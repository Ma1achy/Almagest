// source: cloud/other-peoples f08aa4ddc other-peoples/peoples.ts
import { broken } from '../../../../core/result';
import RECORDS from './records.json';
import { MOVERS, type Move, type People, faults, kardashev, mixed } from './people.ts';
export const MORE: Record<string, Move> = {
  hop: { grade: 0.35, hard: 0.9, turn: 0.6, width: 0.7, speed: 1.1, cost: 1.1, medium: 'land' }, five: { grade: 0.15, hard: 0.45, turn: 0, width: 2.6, speed: 0.35, cost: 0.4, medium: 'land' }, stilt: { grade: 0.18, hard: 0.5, turn: 0.8, width: 1.9, speed: 1.6, cost: 0.9, medium: 'land' },
  float: { grade: 0.3, hard: 9, turn: 3, width: 4, speed: 0.3, cost: 0.03, medium: 'air' }, cordsail: { grade: 0.05, hard: 0.2, turn: 40, width: 3, speed: 7, cost: 0.02, medium: 'air' }, cordrotor: { grade: 0.05, hard: 0.2, turn: 40, width: 5, speed: 2.4, cost: 0.03, medium: 'air' },
  paddle: { grade: 9, hard: 9, turn: 1, width: 0, speed: 6, cost: 0.5, medium: 'air' }, sinker: { grade: 9, hard: 9, turn: 0, width: 12, speed: 14, cost: 0.004, medium: 'air' }, scull: { grade: 9, hard: 9, turn: 1, width: 0, speed: 1.9, cost: 0.3, medium: 'water' }, hull: { grade: 9, hard: 9, turn: 14, width: 5, speed: 5, cost: 0.01, medium: 'water' } };
type Metres = number;
type Degrees = number;
type Watts = number;
export interface Growth {
  want: Record<string, number>; gap: Metres; near: [number, Metres];
  cone?: { to: Degrees; slope: number; share: number; side: number };
  touch?: boolean; file?: number; up?: [Metres, Metres];
  kinds: { form: string; use: string; share: number; size: [number, number]; foot: [Metres, Metres]; high: Metres; whole?: boolean; want?: Record<string, number>; from?: number; most?: number }[];
  per: number }
export interface Other extends People { other: { world: string; level: number; by: string; movers: string[]; heat: Watts; lamps: number; grow: Growth; band: { name: string; micron: number; why: string } } }
type RecordOfPeople = (typeof RECORDS)[keyof typeof RECORDS];
function hasPairs(p: RecordOfPeople): p is RecordOfPeople & Other {
  const grow = p.other.grow;
  return p.body.door.length === 2 && p.senses.band.length === 2 && p.stands.T.length === 2
    && grow.near.length === 2 && (!('up' in grow) || grow.up.length === 2)
    && grow.kinds.every(k => k.size.length === 2 && k.foot.length === 2);
}
export function other(id: string): Other {
  if (!Object.hasOwn(RECORDS, id)) broken(`no people ${id}`);
  const record = RECORDS[id as keyof typeof RECORDS];
  if (!hasPairs(record)) broken(`invalid ranges for people ${id}`);
  return structuredClone(record);
}
export const others = (): Other[] => Object.keys(RECORDS).sort().map(other).sort((a, b) => a.other.level - b.other.level);
export function wrong(p: Other): string[] { const e = faults(p); if (p.other.movers.some(m => !(m in MORE) && !(m in MOVERS))) e.push('unknown way of getting about'); const s = p.other.grow.kinds.reduce((q, k) => q + k.share, 0); if (Math.abs(s - 1) > 0.02) e.push(`kinds add up to ${s}`); if (p.senses.sight === 0 && p.other.lamps > 0) e.push('lamps for the blind'); if (p.other.heat > 1.05 * p.power + 9 * p.body.mass) e.push('gives off more heat than it uses'); return e; }
export interface Dial { imaginedPeople?: boolean; rarity?: number; level?: number }
const hash = (s: number, k: number): number => { let h = Math.imul(s ^ Math.imul(k, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function who(world: string, seed: number, d: Dial = {}): Other | null { if (!d.imaginedPeople) return null; const r = d.rarity ?? 0.02, top = d.level ?? 2, l = others().filter(p => p.other.world === world && p.other.level <= top); if (!l.length || hash(seed, 1) >= r) return null; const w = l.map(p => Math.exp(-1.2 * p.other.level)); let x = hash(seed, 2) * w.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) { x -= w[i]!; if (x <= 0) return l[i]!; } return l[l.length - 1]!; }
export const between = (a: Other, b: Other, t: number, id: string, seed: number): Other => mixed(a, b, t, id, seed) as Other;
export { hash, kardashev };
