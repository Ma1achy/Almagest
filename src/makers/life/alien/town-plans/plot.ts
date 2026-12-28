// source: cloud/other-peoples f08aa4ddc settlements/plot.ts
import { readFileSync, writeFileSync } from '../../../built/towns/node.ts';
type Metres = number;
type Metres2 = number;
type Kilometres = number;
type Celsius = number;
type KgPerM2 = number;
type MetresPerS = number;
type Degrees = number;
type Years = number;
type UnitShare = number;
export const PLOT_VERSION = 1;
export type Point2 = [number, number];
export type Use = 'home' | 'home-farm' | 'home-shop' | 'home-block' | 'home-great' | 'work-smith' | 'work-mill-water' | 'work-mill-wind' | 'work-shed' | 'work-factory' | 'work-office' | 'work-warehouse' | 'work-net' | 'store-barn' | 'store-boat' | 'sacred-small' | 'sacred-great' | 'rule-hall' | 'rule-castle' | 'rule-gate' | 'rule-tower' | 'trade-inn' | 'trade-market' | 'way-station' | 'way-lock' | 'way-toll' | 'way-lighthouse' | 'way-quay' | 'learn' | 'heal' | 'open-green' | 'open-park' | 'open-grave' | 'open-yard';
export interface Access { edge: number; way: string; kind: 'path' | 'lane' | 'road' | 'street' | 'alley' | 'motorway' | 'rail' | 'canal' | 'river' | 'sea'; width: Metres; busy: UnitShare }
export interface Material { id: string; from: Kilometres; cost: number }
export interface Climate { warm: Celsius; cold: Celsius; rain: number; snow: KgPerM2; wind: [MetresPerS, Degrees]; latitude: Degrees; damp: number }
export interface Plot {
  id: string; place: string; people: string; seed: number;
  ring: Point2[]; z: Metres[];
  slope: number; falls: Degrees;
  access: Access[]; party: number[];
  use: Use; first: Years; built: Years; repair: number; empty: Years;
  wealth: number; live: number; work: number; floor: Metres2;
  price: number; storeys: number; back: number | null;
  water: [Metres, Metres] | null; flood: Metres;
  need?: Record<string, number>; was?: { year: Years; use: Use; what: string }[];
  why: string;
}
export interface Work { id: string; kind: 'bridge' | 'ford' | 'tunnel' | 'cutting' | 'bank' | 'lock' | 'aqueduct' | 'weir' | 'quay' | 'breakwater' | 'wall' | 'buoy' | 'beacon'; way: string; mover: string; line: [Metres, Metres, Metres][]; width: Metres; clear: Metres; under: Metres[]; year: Years; repair: number; why: string; need?: Record<string, number> }
export interface PlotFile { v: number; place: string; people: string; year: Years; origin: { land: string; x: Metres; y: Metres; z: Metres }; climate: Climate; materials: Material[]; plots: Plot[]; works: Work[] }
export interface Built { id: string; walls: Point2[][]; eaves: Metres; ridge: Metres; doors: { at: Point2; edge: number; wide: Metres }[]; level: { ring: Point2[]; z: Metres }[]; smoke: [Metres, Metres, Metres][] }
export const area = (r: Point2[]): number => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i]!, b = r[(i + 1) % r.length]!; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export function check(f: PlotFile): string[] { const e: string[] = [], ids = new Set<string>(); if (f.v !== PLOT_VERSION) e.push(`version ${f.v}`); for (const p of f.plots) { const n = p.ring.length; if (ids.has(p.id)) e.push(`${p.id} twice`); ids.add(p.id); if (n < 3) e.push(`${p.id} has ${n} points`); if (area(p.ring) <= 1) e.push(`${p.id} turns the wrong way or is empty`); if (p.z.length !== n) e.push(`${p.id} heights`); if (!p.access.length) e.push(`${p.id} cannot be reached`); for (const a of p.access) if (a.edge < 0 || a.edge >= n) e.push(`${p.id} edge ${a.edge}`); if (p.built > f.year || p.first > p.built) e.push(`${p.id} years`); if (p.ring.some(q => !Number.isFinite(q[0] + q[1])) || p.z.some(z => !Number.isFinite(z))) e.push(`${p.id} numbers`); } return e; }
export const save = (path: string, f: PlotFile): void => writeFileSync(path, JSON.stringify(f, (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v));
export const load = (path: string): PlotFile => JSON.parse(readFileSync(path, 'utf8')) as PlotFile;
