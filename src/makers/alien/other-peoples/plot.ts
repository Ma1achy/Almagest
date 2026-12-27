// @ts-nocheck
// source: cloud/other-peoples f08aa4ddc settlements/plot.ts
// Metres in the settlement's own frame: x east, y north, z up, from the file's `origin`. Rings run counter-clockwise, first point not repeated. Edge i runs from point i to point i+1.
import { readFileSync, writeFileSync } from '../../made/node.ts';
export const PLOT_VERSION = 1;
export type Point2 = [number, number];
export type Use = 'home' | 'home-farm' | 'home-shop' | 'home-block' | 'home-great' | 'work-smith' | 'work-mill-water' | 'work-mill-wind' | 'work-shed' | 'work-factory' | 'work-office' | 'work-warehouse' | 'work-net' | 'store-barn' | 'store-boat' | 'sacred-small' | 'sacred-great' | 'rule-hall' | 'rule-castle' | 'rule-gate' | 'rule-tower' | 'trade-inn' | 'trade-market' | 'way-station' | 'way-lock' | 'way-toll' | 'way-lighthouse' | 'way-quay' | 'learn' | 'heal' | 'open-green' | 'open-park' | 'open-grave' | 'open-yard';
export interface Access {   edge: number; way: string;   kind: 'path' | 'lane' | 'road' | 'street' | 'alley' | 'motorway' | 'rail' | 'canal' | 'river' | 'sea'; /** m, wall to wall */ width: number; /** busy 0..1: where a shop pays */ busy: number }
export interface Material {   id: string; /** how far it comes, km */ from: number;   cost: number }
export interface Climate { /** warmest and coldest month, C */ warm: number; cold: number;   rain: number; /** greatest load, kg/m2 */ snow: number; /** strongest usual wind, m/s, and where it comes FROM, degrees from east */ wind: [number, number]; /** degrees; sign gives the side the noon sun stands */ latitude: number;   damp: number }
export interface Plot {
  id: string; place: string; people: string; seed: number;
  ring: Point2[]; /** height of the ground at each point of the ring as it was before building, m */ z: number[];
  /** rise over run, and the bearing the ground falls toward, degrees from east */ slope: number; falls: number;
    access: Access[];   party: number[];
  use: Use;   first: number; built: number;   repair: number; /** years since anybody lived here; 0 in use */ empty: number;
    wealth: number;   live: number; work: number; /** floor wanted, m2; the builder may fall short */ floor: number;
    price: number; storeys: number;   back: number | null;
  /** water at its edge: height of low and high water, m; null when dry */ water: [number, number] | null; /** height above which a hundred-year flood does not come, m */ flood: number;
  /** what the place asks beyond use, such as light range for a lighthouse, m, or span of a bridge */ need?: Record<string, number>;   was?: { year: number; use: Use; what: string }[];
    why: string;
}
export interface Work { id: string; kind: 'bridge' | 'ford' | 'tunnel' | 'cutting' | 'bank' | 'lock' | 'aqueduct' | 'weir' | 'quay' | 'breakwater' | 'wall' | 'buoy' | 'beacon'; way: string; mover: string; /** centre line with heights of the deck, sill or crest, m */ line: [number, number, number][]; width: number; /** clear height wanted below, m */ clear: number; /** ground or water under each point, m */ under: number[]; year: number; repair: number; why: string; need?: Record<string, number> }
export interface PlotFile { v: number; place: string; people: string; year: number; origin: { /** solved land the frame lies on, and where in it, m */ land: string; x: number; y: number; z: number }; climate: Climate; materials: Material[]; plots: Plot[]; works: Work[] }
export interface Built { id: string;   walls: Point2[][]; /** eaves and ridge over the lowest ground at the walls, m */ eaves: number; ridge: number; doors: { at: Point2; edge: number; wide: number }[];   level: { ring: Point2[]; z: number }[]; smoke: [number, number, number][] }
export const area = (r: Point2[]): number => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i]!, b = r[(i + 1) % r.length]!; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export function check(f: PlotFile): string[] { const e: string[] = [], ids = new Set<string>(); if (f.v !== PLOT_VERSION) e.push(`version ${f.v}`); for (const p of f.plots) { const n = p.ring.length; if (ids.has(p.id)) e.push(`${p.id} twice`); ids.add(p.id); if (n < 3) e.push(`${p.id} has ${n} points`); if (area(p.ring) <= 1) e.push(`${p.id} turns the wrong way or is empty`); if (p.z.length !== n) e.push(`${p.id} heights`); if (!p.access.length) e.push(`${p.id} cannot be reached`); for (const a of p.access) if (a.edge < 0 || a.edge >= n) e.push(`${p.id} edge ${a.edge}`); if (p.built > f.year || p.first > p.built) e.push(`${p.id} years`); if (p.ring.some(q => !Number.isFinite(q[0] + q[1])) || p.z.some(z => !Number.isFinite(z))) e.push(`${p.id} numbers`); } return e; }
export const save = (path: string, f: PlotFile): void => writeFileSync(path, JSON.stringify(f, (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v));
export const load = (path: string): PlotFile => JSON.parse(readFileSync(path, 'utf8')) as PlotFile;
