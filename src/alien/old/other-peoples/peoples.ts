// @ts-nocheck
// The old makers' own text (cloud/other-peoples f08aa4ddc, photoreal/tools/objects/other-peoples/peoples.ts): only where it imports from is changed, and what a line of its own says. Do not edit; ask it from outside.
// Peoples that are not human. The record is the shared one of ../settlements/people.ts, unchanged; `other` holds what it could not say. Six designed records lie in records/, any mix of two is a record too.
import RECORDS from './records.json';
import { MOVERS, type Move, type People, faults, kardashev, mixed } from './people.ts';
/** Ways of getting about that people have not: used like MOVERS, listed apart so that the shared table stays as it is. */
export const MORE: Record<string, Move> = {
  hop: { grade: 0.35, hard: 0.9, turn: 0.6, width: 0.7, speed: 1.1, cost: 1.1, medium: 'land' }, five: { grade: 0.15, hard: 0.45, turn: 0, width: 2.6, speed: 0.35, cost: 0.4, medium: 'land' }, stilt: { grade: 0.18, hard: 0.5, turn: 0.8, width: 1.9, speed: 1.6, cost: 0.9, medium: 'land' },
  float: { grade: 0.3, hard: 9, turn: 3, width: 4, speed: 0.3, cost: 0.03, medium: 'air' }, cordsail: { grade: 0.05, hard: 0.2, turn: 40, width: 3, speed: 7, cost: 0.02, medium: 'air' }, cordrotor: { grade: 0.05, hard: 0.2, turn: 40, width: 5, speed: 2.4, cost: 0.03, medium: 'air' },
  paddle: { grade: 9, hard: 9, turn: 1, width: 0, speed: 6, cost: 0.5, medium: 'air' }, sinker: { grade: 9, hard: 9, turn: 0, width: 12, speed: 14, cost: 0.004, medium: 'air' }, scull: { grade: 9, hard: 9, turn: 1, width: 0, speed: 1.9, cost: 0.3, medium: 'water' }, hull: { grade: 9, hard: 9, turn: 14, width: 5, speed: 5, cost: 0.01, medium: 'water' } };
/** How a settlement of theirs grows: numbers only, read by grow.ts. */
export interface Growth {
  /** Weight of each field of the land in choosing a place; negative shuns it. */ want: Record<string, number>; /** Clear space kept round a plot, m. */ gap: number; /** Pull toward what stands already, and how far it reaches, m. */ near: [number, number];
  /** Nobody may stand in this cone from another: bearing it falls toward (degrees from east), its height over its length, and how much of a neighbour may be covered. Shade for one people, a wake for another. */ cone?: { to: number; slope: number; share: number; side: number };
  /** Plots press against each other like bubbles. */ touch?: boolean; /** They stand in files along the slope (0) or across it (1), and how strictly. */ file?: number; /** Height free to choose, m above the ground: fliers, hangers, swimmers. */ up?: [number, number];
  /** What is built, share of each, size range, footprint length and breadth for size 1 (m), height for size 1. */ kinds: { form: string; use: string; share: number; size: [number, number]; foot: [number, number]; high: number; whole?: boolean; want?: Record<string, number>; /** not before this share of the history */ from?: number; most?: number }[];
  /** Bodies in one plot of size 1. */ per: number }
export interface Other extends People { other: { world: string; /** The best measure we have of how far their tools reach, 0 hands only .. 1 like ours .. 2 far beyond. */ level: number; /** How they find their way, in words, and which way of getting about each kind of load takes. */ by: string; movers: string[]; /** Waste heat for each body, W: what makes them visible in the thermal infrared. */ heat: number; /** Light they need at night: none for the blind. */ lamps: number; grow: Growth; band: { name: string; micron: number; why: string } } }
export const other = (id: string): Other => structuredClone(RECORDS[id]) as Other;
export const others = (): Other[] => Object.keys(RECORDS).sort().map(other).sort((a, b) => a.other.level - b.other.level);
/** What is wrong with a record; the shared test first, then ours. */
export function wrong(p: Other): string[] { const e = faults(p); if (p.other.movers.some(m => !(m in MORE) && !(m in MOVERS))) e.push('unknown way of getting about'); const s = p.other.grow.kinds.reduce((q, k) => q + k.share, 0); if (Math.abs(s - 1) > 0.02) e.push(`kinds add up to ${s}`); if (p.senses.sight === 0 && p.other.lamps > 0) e.push('lamps for the blind'); if (p.other.heat > 1.05 * p.power + 9 * p.body.mass) e.push('gives off more heat than it uses'); return e; }
/** The switch and the two dials. Off: nobody, and nothing of the world is read or changed. `rarity`: share of fit worlds that ever had makers; `level`: the highest level allowed. */
export interface Dial { imaginedPeople?: boolean; rarity?: number; level?: number }
const hash = (s: number, k: number): number => { let h = Math.imul(s ^ Math.imul(k, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Who lives on a world, if anybody. How long a level lasts sets how often it is met: each step up is rarer (OURS). */
export function who(world: string, seed: number, d: Dial = {}): Other | null { if (!d.imaginedPeople) return null; const r = d.rarity ?? 0.02, top = d.level ?? 2, l = others().filter(p => p.other.world === world && p.other.level <= top); if (!l.length || hash(seed, 1) >= r) return null; const w = l.map(p => Math.exp(-1.2 * p.other.level)); let x = hash(seed, 2) * w.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) { x -= w[i]!; if (x <= 0) return l[i]!; } return l[l.length - 1]!; }
/** Between two peoples: numbers mixed, words, lists and forms from the nearer. */
export const between = (a: Other, b: Other, t: number, id: string, seed: number): Other => mixed(a, b, t, id, seed) as Other;
export { hash, kardashev };
