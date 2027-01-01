// source: cloud/dinosaurs 9aba078c8 dinosaurs/clock.ts
import * as det from '../../../../core/math/det';
type MillionYearsAgo = number;
type Celsius = number;
type Ppm = number;
type Percent = number;
type Metres = number;
type Hours = number;
type Degrees = number;
type MetresPerSecond = number;
const PAST: [ma: MillionYearsAgo, warmthC: Celsius, co2Ppm: Ppm, oxygenPct: Percent, seaM: Metres][] = [
  [260, 27, 900, 26, 0], [250, 32, 2500, 19, -10], [230, 26, 2000, 19, 10],
  [200, 23, 1500, 19, -10], [170, 21, 1100, 20, 30], [150, 21, 1200, 21, 80],
  [120, 20, 1000, 23, 100], [92, 28, 1100, 24, 210], [70, 23, 700, 25, 110],
  [66.05, 24, 800, 25, 90], [66.04, 9, 1200, 24, 90], [66.02, 26, 1600, 24, 85],
  [50, 27, 1100, 23, 80], [34, 18, 600, 22, 40], [15, 18, 450, 21, 30],
  [3, 16, 380, 21, 15], [0, 14.5, 280, 21, 0],
];
export interface Sky {
  warmth: Celsius;
  co2: Ppm;
  oxygen: Percent;
  sea: Metres;
  day: Hours;
  days: number;
  sun: number;
}
export function sky(ma: number): Sky { const t = Math.min(260, Math.max(0, ma)); let i = 0; while (i < PAST.length - 2 && PAST[i + 1]![0] > t) i++; const a = PAST[i]!, b = PAST[i + 1]!, f = (a[0] - t) / (a[0] - b[0] || 1), m = (k: number) => a[k]! + (b[k]! - a[k]!) * Math.min(1, Math.max(0, f)); const days = 365.25 + 6.75 * t / 70; return { warmth: m(1), co2: m(2), oxygen: m(3), sea: m(4), days, day: 24 * 365.25 / days, sun: 1 / (1 + 0.4 * t / 4567) }; }
export interface Kind { id: string;   from: number; to: number; where: string[]; what: 'plant' | 'dinosaur' | 'bird' | 'flying reptile' | 'sea reptile';   kg?: number; hip?: number; foot?: number }
// source: ESTIMATE, textbook stratigraphic ranges
export const KINDS: Kind[] = [
  { id: 'conifer', from: 310, to: 0, where: ['*'], what: 'plant' }, { id: 'ginkgo', from: 270, to: 0, where: ['*'], what: 'plant' }, { id: 'cycad', from: 270, to: 0, where: ['*'], what: 'plant' }, { id: 'fern', from: 360, to: 0, where: ['*'], what: 'plant' }, { id: 'cycadeoid', from: 230, to: 66.04, where: ['*'], what: 'plant' }, { id: 'horsetail', from: 360, to: 0, where: ['*'], what: 'plant' },
  { id: 'flower', from: 130, to: 0, where: ['*'], what: 'plant' }, { id: 'broad-leaved tree', from: 100, to: 0, where: ['*'], what: 'plant' }, { id: 'grass', from: 70, to: 0, where: ['*'], what: 'plant' }, { id: 'grassland', from: 20, to: 0, where: ['*'], what: 'plant' },
  { id: 'brachiosaurus', from: 154, to: 150, where: ['west america'], what: 'dinosaur', kg: 29000, hip: 3.4, foot: 0.95 }, { id: 'stegosaurus', from: 155, to: 145, where: ['west america'], what: 'dinosaur', kg: 1600, hip: 1.6, foot: 0.40 }, { id: 'microraptor', from: 122, to: 118, where: ['north-east asia'], what: 'dinosaur', kg: 0.55, hip: 0.25, foot: 0.055 }, { id: 'borealopelta', from: 112, to: 109, where: ['west america'], what: 'dinosaur', kg: 1400, hip: 1.2, foot: 0.36 },
  { id: 'elasmosaurus', from: 81, to: 80, where: ['inland sea'], what: 'sea reptile', kg: 3500 }, { id: 'quetzalcoatlus', from: 69, to: 66.04, where: ['west america'], what: 'flying reptile', kg: 220, hip: 1.9, foot: 0.30 }, { id: 'edmontosaurus', from: 73, to: 66.04, where: ['west america'], what: 'dinosaur', kg: 6000, hip: 2.4, foot: 0.62 }, { id: 'triceratops', from: 68, to: 66.04, where: ['west america'], what: 'dinosaur', kg: 7000, hip: 2.1, foot: 0.52 }, { id: 'tyrannosaurus', from: 68, to: 66.04, where: ['west america'], what: 'dinosaur', kg: 7800, hip: 3.0, foot: 0.85 },
  { id: 'birds', from: 150, to: 0, where: ['*'], what: 'bird' } ];
export const PLACES_THEN: Record<string, { ma: number; where: string }> = { 'jurassic-plain': { ma: 151, where: 'west america' }, 'jehol-lake': { ma: 120, where: 'north-east asia' }, 'hell-creek': { ma: 66.5, where: 'west america' }, 'nesting-ground': { ma: 72, where: 'west america' }, 'inland-sea': { ma: 80.5, where: 'inland sea' }, 'fern-coast': { ma: 110, where: 'west america' } };
export const alive = (ma: number, where: string, what?: Kind['what']): Kind[] => KINDS.filter(k => ma <= k.from && ma > k.to - (k.to === 0 ? 1e-9 : 0) && (k.where[0] === '*' || k.where.includes(where)) && (!what || k.what === what));
export function wrongs(ma: number, where: string, cast: string[]): string[] { const l = alive(ma, where).map(k => k.id); return cast.filter(c => !l.includes(c)).map(c => { const k = KINDS.find(q => q.id === c); return !k ? `${c}: no record` : ma > k.from ? `${c}: ${(ma - k.from).toFixed(0)} million years too early` : ma <= k.to ? `${c}: gone since ${k.to} million years ago` : `${c}: never lived in ${where}`; }); }
const u = (s: number, k: number): number => { let h = Math.imul(s ^ Math.imul(k, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export interface World {
  seed: number;
  age: number;
  g: number;
  T: Celsius;
  water: number;
  oxygen: Percent;
  imaginedLife?: boolean;
}
export function stage(w: World): number | null { if (!w.imaginedLife || w.g < 4 || w.g > 16 || w.T < 3 || w.T > 38 || w.water < 0.2 || w.water > 0.97 || w.oxygen < 12) return null; const start = 3000 + 3000 * u(w.seed, 1), pace = 0.6 + 0.9 * u(w.seed, 2), t = (w.age * 1000 - start) * pace; return t < 0 ? null : 360 - t; }
// source: ESTIMATE, ~100 Myr mean impact interval
export const dying = (seed: number, from = 230): number | null => { const wait = -100 * det.log(1 - u(seed, 3)); return wait < from ? from - wait : null; };
export interface Find {
  kind: string;
  what: 'bone' | 'skeleton' | 'track';
  x: Metres;
  y: Metres;
  yaw: Degrees;
  whole: number;
  prints?: [Metres, Metres][];
  foot?: Metres;
  speed?: MetresPerSecond;
}
// source: ESTIMATE, ~1 scrap/400 m^2, 1 skeleton/40000 m^2 (side in m)
export function finds(seed: number, laid: number, where: string, now: number, side: number): Find[] { if (laid <= now + 0.01) return []; const l = alive(laid, where).filter(k => k.kg), out: Find[] = []; if (!l.length) return out; const w = l.map(k => det.pow(k.kg!, 0.25)), sum = w.reduce((a, b) => a + b, 0), pick = (r: number): Kind => { let x = r * sum; for (let i = 0; i < l.length; i++) if ((x -= w[i]!) <= 0) return l[i]!; return l[l.length - 1]!; }, count = (rate: number, k: number): number => { const m = rate * side * side; return Math.floor(m) + (u(seed, k) < m % 1 ? 1 : 0); };
  for (const [what, rate, s] of [['bone', 1 / 400, 10], ['skeleton', 1 / 40000, 20], ['track', 1 / 6000, 30]] as const) for (let i = 0, n = count(rate, s); i < n; i++) { const r = (j: number) => u(seed * 31 + s * 1009 + i * 97, j), k = pick(r(1)), f: Find = { kind: k.id, what, x: side * r(2), y: side * r(3), yaw: 360 * r(4), whole: what === 'bone' ? 0.02 + 0.1 * r(5) : 0.3 + 0.6 * r(5) }; if (what === 'track') { if (!k.foot || !k.hip) continue; const fr = 0.08 + 0.22 * r(6), v = Math.sqrt(fr * 9.81 * k.hip), step = trail(v, k.hip) / 2; f.foot = k.foot; f.speed = v; f.prints = Array.from({ length: 4 + Math.floor(10 * r(7)) }, (_, j) => [j * step * (1 + 0.04 * (u(seed + j, 8) - 0.5)), (j % 2 ? 1 : -1) * k.foot! * 0.55]); } out.push(f); } return out; }
// source: Alexander (1976), S29 (v in m/s, h in m)
export const trail = (v: number, h: number): number => det.pow((v / 0.25 / Math.sqrt(9.81) * det.pow(h, 1.17)), (1 / 1.67));
export const speed = (stride: number, h: number): number => 0.25 * Math.sqrt(9.81) * det.pow(stride, 1.67) * det.pow(h, -1.17);
