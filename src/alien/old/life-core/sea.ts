// The old maker's own text (cloud/alien-seas-2 289eefed4, photoreal/tools/objects/life-core/sea.ts); its last lines, which read the command line, are a function here.
// Animals of a sea, from the conditions at one place in it. The record is the shared one (genome.ts) with a part for water; this file holds the laws of
// water, draws founding plans, branches kin from them, and lets a food web decide who is there and how many. Nothing here knows the name of a place.
//   node sea.ts '{"seed":1,...}'   prints one line for each kind: words of the form key:number,number
// Labels: SUMMARY (search summary of the source, listed in docs/objects/alien-seas.md), PRIOR (memory), OURS (chosen).
import { Rand, clamp, mix, sat, smooth } from '../living-ground/kit.ts';
import { type BeastPlan, type Genome, type Home, founders, kin } from './genome.ts';

/** The place, as numbers. The painter works them out from the planet record, the water's own spectrum and the floor. */
export interface Sea {
  seed: number; /** Photons left here in the best band, over those above the water. */ light: number; /** Wavelength that has most of them, nm. */ best: number; /** Distance at which a black thing is lost to sight, m. */ see: number;
  /** m below the surface, and above the floor (or below a roof of ice). */ depth: number; clear: number; /** Pressure, bar. */ bar: number; /** C. */ T: number; /** Free oxygen over that of Earth's surface water. */ oxygen: number;
  /** How readily lime can be laid down: 1 as in Earth's warm seas, 0 where shells dissolve. */ lime: number; /** Food made by light in the water above, and by springs here, gC a square metre a day. */ grown: number; spring: number; /** Hiding places: 0 open water .. 1 thicket. */ shelter: number; /** 1 under ice. */ roof: number; /** Kinship to Earth's own plans: 0 none (owned by the job earth-cousins). */ kinship?: number;
}
export type Drive = 'wave' | 'flap' | 'ripple' | 'row' | 'jet';
export const DRIVES: Drive[] = ['wave', 'flap', 'ripple', 'row', 'jet'];
export type Eats = 'drift' | 'crumbs' | 'turf' | 'meat';
/** One fin, or a pair. Lengths over body length. */
export interface Fin { /** Middle of its foot along the body, 0 nose .. 1 tail. */ at: number; /** Length of its foot. */ base: number; span: number; /** How far its tip lies behind its foot, over the span. */ sweep: number; /** Round the body: 0 the side, 1 the top, -1 below. */ round: number; /** Tip width over foot. */ tip: number; pair: boolean; /** 0 stiff .. 1 a rippling film. */ soft: number; /** Notches in the free edge. */ cut: number }
export interface SeaPart {
  drive: Drive; /** Waves along the body or fin at one moment. */ waves: number; /** Swing of the tail over length, side to side. */ swing: number; /** 1 beats up and down, 0 side to side. */ level: number;
  fins: Fin[]; /** Paddle pairs in a row: number, length over body, width over length. */ rows: number; paddle: number; blade: number;
  /** Arms or feelers in a ring: number, length, thickness; 0 at the mouth, 1 behind. */ arms: number; armL: number; armR: number; armAt: number; /** Leaves at the ends of the arms. */ club: number;
  /** Tail fin: height, fork. */ tail: number; fork: number; /** Mouth width over head, and combs held in it. */ gape: number; sift: number;
  /** Share of the body one sees through. */ clear: number; /** Mirror plates on the sides. */ silver: number; /** Dark above, pale below. */ shade: number;
  /** Turns of a body rolled like a spring. */ coil: number; /** Bodies joined in a line, and how: 0 a line, 1 round a helix. */ chain: number; lay: number;
  /** Outer gills, as length over body. */ gill: number; /** Bell: height over width, lobes, veils, threads. */ bell: number; lobes: number; veils: number; threads: number;
  /** Lamps sit: 0 along the belly, 1 at the ends of arms and fins, 2 on a stalk before the mouth, 3 in rows on the sides. */ lampAt: number;
  eats: Eats; /** Three sets of pigment bands: back, belly, fins; nm, nm, strength. */ dyes: [number, number, number][][]; /** Bands, spots, mottle, lines: 0..3, and their size over length. */ marks: number; markSize: number;
}

/** Laws of water. Each returns what the place leaves room for. */
export const WATER = {
  /** Viscosity of water over that at 20 C (PRIOR, a fit good to 5 % from 0 to 40 C). */ thick: (T: number): number => 1.79 * Math.exp(-0.0337 * T + 0.000221 * T * T),
  /** How much a hunt by sight pays: falls with light over some ten million-fold and with short sight. Deep animals live slowly because this falls, not because of pressure or cold (visual interactions: Childress, Seibel; SUMMARY). The curve is OURS. */
  sight: (s: Sea): number => smooth(-8.5, -2.5, Math.log10(Math.max(1e-12, s.light))) * s.see / (s.see + 9),
  /** Share of full activity that breath allows: demand of an active animal must stay under the supply (metabolic index: Deutsch; SUMMARY). */ breath: (s: Sea): number => sat(s.oxygen * (s.T > 20 ? Math.pow(2, -(s.T - 20) / 20) : 1)) ** 0.6,
  /** Activity, 0..1. */ pace: (s: Sea): number => (0.12 + 0.88 * WATER.sight(s)) * (0.10 + 0.90 * WATER.breath(s)),
  /** Eye over the usual size: grows as daylight fades to about 1000 m, then shrinks again where only points of living light are left and food is short (Warrant and Locket; SUMMARY). */
  eye: (s: Sea): number => { const l = Math.log10(Math.max(1e-14, s.light)); return l > -9 ? mix(1.9, 0.9, smooth(-7, -0.5, l)) : mix(0.35, 1.9, smooth(-13, -9, l)); },
  /** Food that sinks past depth z of what is made above: (z/100)^-.86 below 100 m (Martin; SUMMARY), a tenth to a quarter leaving the lit layer (PRIOR). */ sinks: (z: number): number => z < 60 ? 1 : 0.2 * (Math.max(z, 100) / 100) ** -0.86,
  /** Carbon one animal of m kg burns, gC a day: .3 at 1 kg and 20 C, by m^.75, doubling for 10 C, and by its pace (PRIOR). */ burns: (m: number, T: number, pace: number): number => 0.3 * m ** 0.75 * 2 ** ((T - 20) / 10) * (0.15 + 0.85 * pace),
  /** Share passed from eaten to eater: 3.7 to 12.4 % measured in the North Sea (SUMMARY). */ passes: 0.10,
  /** An eater's mass over that of its food: hundreds to thousands, rising with size (Barnes 2010; SUMMARY). Bell in log mass, OURS in width. */ bite: (eater: number, eaten: number): number => { const r = Math.log10(eater / eaten), at = 2.0 + 0.25 * sat((Math.log10(eater) + 4) / 7) * 4; return Math.exp(-(((r - at) / 1.1) ** 2)); },
  /** Lamps in dim water: three in four open-water animals have them at every depth (Martini and Haddock; SUMMARY), but they only show below a millionth of daylight. */ lamps: (s: Sea): number => mix(0.12, 0.76, smooth(-1.5, -4.5, Math.log10(Math.max(1e-14, s.light)))),
};
/** How well each way of moving pays here. Weights OURS, reasons beside them. */
export function ways(s: Sea): Record<Drive, number> { const p = WATER.pace(s), v = WATER.thick(s.T); return {
  wave: 0.25 + 1.0 * p, // sculling with the whole body is quick and dear
  flap: 0.10 + 0.9 * p * (1 - s.shelter) + 0.25 * (1 - s.shelter) * s.roof, // wings need room
  ripple: 0.20 + 0.55 * s.shelter + 0.35 * (1 - p), // a rippling fin holds the body still: thickets, and the dark
  row: 0.15 + 0.35 * v / 1.8 + 0.35 * s.roof, // many paddles suit small bodies in stiff water
  jet: 0.12 + 0.75 * (1 - p) * (1 - 0.6 * s.shelter), // squeezing jelly is slow and nearly free
}; }

const pick = <T>(R: Rand, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(R.u() * l.length))]!;
const span = (R: Rand, a: number, b: number): number => a + (b - a) * R.u();
/** Pigments that suit the light: what is not lit need not be hidden; blue light alone makes red black; sunlit thickets have patterns to tell kinds apart (Johnsen; SUMMARY). */
function dyes(s: Sea, R: Rand): [number, number, number][][] {
  const lit = Math.log10(Math.max(1e-14, s.light)), show = smooth(-1.6, -0.3, lit), deep = smooth(-2.2, -4.0, lit);
  const bright: [number, number, number][] = pick(R, [[[440, 60, 2.6], [500, 40, 1.8]], [[550, 50, 2.8], [500, 35, 0.8]], [[590, 60, 2.4], [660, 45, 1.6]], [[430, 45, 1.4], [600, 50, 2.6]], [[480, 90, 1.4], [600, 60, 0.6]], [[455, 45, 3.2], [560, 35, 1.8]]]);
  const red: [number, number, number][] = [[470, 75, 3.0 + 3 * R.u()], [555, 38, 1.4 + 2.4 * R.u()]], black: [number, number, number][] = [[550, 260, 5 + 5 * R.u()]], sulphur: [number, number, number][] = [[505, 45, 2.5], [590, 25, 0.8]];
  const back = deep > R.u() ? (R.u() < 0.6 ? red : black) : show > R.u() ? bright : [[470, 90, 0.7 + R.u()], [620, 90, 0.4 * R.u()]] as [number, number, number][], own = s.oxygen < 0.05 ? [...back, ...sulphur] : back;
  const k = (l: [number, number, number][], q: number): [number, number, number][] => l.map(d => [d[0], d[1], d[2] * q]); return [own, k(own, deep > 0.5 ? 0.7 : 0.18), show > 0.4 && R.u() < 0.5 ? pick(R, [[[440, 50, 2.2]], [[560, 45, 2.0]], [[610, 50, 1.8]]]) as [number, number, number][] : k(own, 0.45)];
}
/** The part for water, drawn for one drive in one place. */
function part(s: Sea, R: Rand, drive: Drive): SeaPart {
  const p = WATER.pace(s), open = 1 - s.shelter, lit = Math.log10(Math.max(1e-14, s.light)), fins: Fin[] = [], fin = (o: Partial<Fin>): void => { fins.push({ at: 0.4, base: 0.2, span: 0.2, sweep: 0.6, round: 0, tip: 0.3, pair: true, soft: 0.3, cut: 0, ...o }); }, level = drive === 'flap' ? 1 : R.u() < 0.35 ? 1 : 0;
  if (drive === 'wave') { const n = Math.floor(3 * R.u()); fin({ at: span(R, 0.22, 0.34), base: span(R, 0.05, 0.14), span: span(R, 0.10, 0.26), sweep: span(R, 0.4, 1.3), round: -0.25 }); for (let i = 0; i < n; i++) fin({ at: span(R, 0.35, 0.75), base: span(R, 0.08, 0.45), span: span(R, 0.05, 0.16), round: i % 2 ? -1 : 1, pair: false, sweep: span(R, 0.3, 1.2), tip: span(R, 0.2, 0.9), soft: 0.5 }); }
  if (drive === 'flap') { const n = 1 + Math.floor(2.4 * R.u() ** 1.4); for (let i = 0; i < n; i++) fin({ at: n === 1 ? span(R, 0.34, 0.46) : mix(0.26, 0.72, i / (n - 1)), base: span(R, 0.16, 0.62) / n ** 0.6, span: span(R, 0.38, 0.95) * (i ? 0.7 : 1), sweep: span(R, 0.15, 0.95), tip: span(R, 0.06, 0.4), soft: span(R, 0.2, 0.5), cut: R.u() < 0.3 ? span(R, 0.1, 0.5) : 0 }); }
  if (drive === 'ripple') { const k = R.u(); if (k < 0.4) fin({ at: 0.5, base: 0.84, span: span(R, 0.07, 0.26), round: 0, tip: 0.9, sweep: 0.05, soft: 1 }); else if (k < 0.7) { fin({ at: 0.52, base: span(R, 0.6, 0.85), span: span(R, 0.08, 0.24), round: 1, pair: false, tip: 0.9, sweep: 0.1, soft: 1 }); if (R.u() < 0.5) fin({ at: 0.6, base: 0.5, span: span(R, 0.06, 0.18), round: -1, pair: false, tip: 0.9, sweep: 0.1, soft: 1 }); } else { const m = 3 + Math.floor(3 * R.u()); for (let i = 0; i < m; i++) fin({ at: 0.5, base: span(R, 0.6, 0.85), span: span(R, 0.06, 0.18), round: -1 + 2 * (i + 0.5) / m, pair: true, tip: 0.9, sweep: 0.05, soft: 1 }); } }
  const rows = drive === 'row' ? 5 + Math.floor(11 * R.u()) : 0, jet = drive === 'jet', squid = jet && R.u() < 0.35 && p > 0.15;
  if (squid && R.u() < 0.8) fin({ at: 0.84, base: span(R, 0.12, 0.4), span: span(R, 0.12, 0.34), sweep: span(R, 0, 0.6), tip: 0.2, soft: 0.7 });
  const hide = open * smooth(-9, -5, lit) * smooth(0.5, -1.5, lit + 0.2), glass = jet && !squid ? span(R, 0.75, 0.97) : R.u() < 0.45 * open * (1 - p) ? span(R, 0.3, 0.75) : 0;
  return { drive, waves: drive === 'ripple' ? span(R, 1.2, 4.5) : span(R, 0.55, 1.3), swing: drive === 'wave' ? span(R, 0.13, 0.24) : 0.04, level, fins, rows, paddle: span(R, 0.10, 0.30), blade: span(R, 0.14, 0.55),
    arms: squid ? 6 + 2 * Math.floor(3 * R.u()) : R.u() < 0.25 ? 2 + Math.floor(5 * R.u()) : 0, armL: span(R, 0.25, 1.3), armR: span(R, 0.012, 0.035), armAt: squid || R.u() < 0.7 ? 0 : 1, club: R.u() < 0.4 ? span(R, 0.3, 1) : 0,
    tail: drive === 'wave' ? span(R, 0.12, 0.40) : R.u() < 0.4 ? span(R, 0.05, 0.2) : 0, fork: sat(p * 1.3 - 0.15 + 0.3 * (R.u() - 0.5)), gape: span(R, 0.35, 0.8), sift: 0, clear: glass, silver: glass > 0.2 ? 0 : hide * R.u(), shade: s.light > 1e-5 ? span(R, 0.4, 1) * open : 0,
    coil: !jet && R.u() < 0.10 ? span(R, 0.6, 1.8) : 0, chain: jet && !squid && R.u() < 0.35 ? 8 + Math.floor(30 * R.u()) : 1, lay: R.u() < 0.5 ? 1 : 0, gill: s.oxygen < 0.4 ? span(R, 0.1, 0.35) : R.u() < 0.1 ? 0.1 : 0,
    bell: jet && !squid ? (R.u() < 0.5 ? span(R, 0.2, 0.5) : span(R, 0.6, 1.6)) : 0, lobes: pick(R, [4, 5, 6, 7, 8, 9, 12, 16]), veils: R.u() < 0.3 ? 0 : 2 + Math.floor(5 * R.u()), threads: R.u() < 0.35 ? 8 + Math.floor(30 * R.u()) : 0, lampAt: Math.floor(4 * R.u()), eats: 'drift', dyes: dyes(s, R), marks: Math.floor(4 * R.u()), markSize: span(R, 0.03, 0.16) };
}
/** Body from the drive: long for waves, deep and wide for wings, short and round for jets. */
function trunk(b: BeastPlan, s: Sea, R: Rand): void { const d = b.sea!.drive, p = WATER.pace(s), slim = d === 'wave' ? mix(0.13, 0.055, R.u() ** 0.7) : d === 'flap' ? span(R, 0.09, 0.17) : d === 'ripple' ? span(R, 0.045, 0.13) : d === 'row' ? span(R, 0.08, 0.16) : span(R, 0.10, 0.2), chest = mix(0.24, 0.5, R.u());
  b.L = 1; b.girth = [0.10, 0.34, 0.55, 0.77, 0.97].map(x => slim * (x < chest ? (x / chest) ** 0.55 : Math.max(0.10, (1 - ((x - chest) / (1.04 - chest)) ** 1.6)) ** (0.8 + 0.5 * p)) * (1 + 0.18 * (R.u() - 0.5))) as BeastPlan['girth'];
  b.deep = d === 'flap' ? span(R, 0.45, 0.8) : d === 'row' ? span(R, 0.5, 0.85) : d === 'wave' ? span(R, 0.95, 2.1) : span(R, 0.7, 1.7); b.arch = 0.12 * (R.u() - 0.4); b.limbs = []; b.neck = 0; b.bag = 0; b.trail = 0; }

/** What the place asks of a plan: pace into shape, breath into gills and size, lime and hunters into plates, light into eyes. Says what it changed. */
export function suit(g: Genome, s: Sea, hunted: number): { g: Genome; notes: string[]; mass: number } {
  const o: Genome = structuredClone(g), b = o.beast!, q = b.sea!, notes: string[] = [], p = WATER.pace(s);
  b.eye = clamp(b.eye * WATER.eye(s) / 1.0, 0, 0.42); if (s.light < 1e-9 && b.eye < 0.055) { b.eyes = 0; b.feelers = Math.max(1, b.feelers); notes.push('blind, feels its way'); } else b.eyes = clamp(b.eyes, 1, 3);
  const most = 2.2 * (Math.max(0.02, s.grown * WATER.sinks(s.depth) + s.spring) / 0.3) ** 0.4 * (0.35 + 0.65 * WATER.breath(s)) * 12; if (o.size > most) { notes.push(`size ${o.size.toFixed(1)} to ${most.toFixed(1)} m by food and breath`); o.size = most; }
  const armour = sat(s.lime) * sat(0.25 + 0.9 * hunted) * (1 - q.clear); if (b.plates > armour) { if (armour < 0.25) notes.push(s.lime < 0.3 ? 'too little lime for plates' : 'little to guard against'); b.plates = armour; } if (s.oxygen < 0.4 && q.gill < 0.08) { q.gill = 0.12 + 0.2 * (0.4 - s.oxygen); notes.push('outer gills'); }
  if (q.eats !== 'drift') q.sift = 0; else q.sift = q.drive === 'jet' && !q.arms ? 0 : sat(0.35 + 0.25 * Math.log10(Math.max(0.05, o.size) / 0.1)); if (q.eats === 'drift' && o.size > 1.5) q.gape = Math.max(q.gape, 0.85); if (q.eats === 'meat' && p < 0.3) { q.gape = Math.max(q.gape, 0.9); if (s.light < 1e-6 && b.lamps) q.lampAt = 2; }
  // mass: solid flesh at the density of water, a watery body deep down, a bell mostly water
  const L = o.size, vol = q.bell ? 0.12 * L ** 3 * Math.min(1, q.bell) * (q.chain > 1 ? 0.02 * q.chain : 1) : L ** 3 * b.girth.reduce((a, r) => a + Math.PI * r * r * b.deep / 5, 0) + q.fins.reduce((a, f) => a + (f.pair ? 2 : 1) * 0.012 * f.base * f.span, 0) * L ** 3; return { g: o, notes, mass: Math.max(1e-6, 1030 * vol * (1 - 0.92 * q.clear)) };
}
/** A relative of a water plan: the shared `kin`, and the part for water slides with it. */
export function seaKin(g: Genome, seed: number, step: number): Genome { const o = kin(g, seed, step), q = structuredClone(g.beast!.sea!), R = new Rand((o.seed ^ 0x51ea) >>> 0); for (let i = 0; i < 4; i++) R.u(); const j = (v: number, k = 0.8): number => v * Math.exp(k * step * 1.6 * (R.u() - 0.5)), odd = (): boolean => R.u() < 0.3 * step;
  for (const f of q.fins) { f.base = clamp(j(f.base), 0.03, 0.9); f.span = clamp(j(f.span), 0.03, 1.2); f.sweep = clamp(f.sweep + step * (R.u() - 0.5), 0, 1.6); f.tip = clamp(j(f.tip), 0.05, 1); f.at = clamp(f.at + 0.2 * step * (R.u() - 0.5), 0.12, 0.9); }
  if (odd() && q.fins.length && q.fins.length < 5) { const f = q.fins[Math.floor(R.u() * q.fins.length)]!; q.fins.push({ ...f, at: clamp(f.at + 0.25, 0.1, 0.92), span: f.span * 0.6 }); } if (odd() && q.fins.length > 2) q.fins.pop();
  q.waves = clamp(j(q.waves), 0.5, 7); q.armL = j(q.armL); q.tail = j(q.tail); if (q.rows) q.rows = clamp(Math.round(j(q.rows)), 3, 24); q.paddle = clamp(j(q.paddle), 0.06, 0.4); if (odd()) q.arms = q.arms ? 0 : 4; if (odd()) q.lampAt = Math.floor(4 * R.u()); if (q.bell) { q.bell = clamp(j(q.bell), 0.18, 1.9); q.lobes = Math.max(3, Math.round(j(q.lobes))); q.threads = Math.round(j(q.threads)); if (odd()) q.veils = Math.floor(6 * R.u()); } if (q.chain > 1) q.chain = clamp(Math.round(j(q.chain)), 4, 60); q.markSize = clamp(j(q.markSize), 0.02, 0.3); if (R.u() < step) q.marks = Math.floor(4 * R.u()); for (const set of q.dyes) for (const d of set) { d[0] += 26 * step * (R.u() - 0.5); d[2] = j(d[2], 0.9); }
  o.beast!.sea = q; if (g.beast!.sea!.drive !== 'flap') o.beast!.deep = clamp(o.beast!.deep, 0.5, 2.4); return o; }
/** Founding plans of this sea: ways of moving are drawn by how well they pay here, no way twice before the third. */
export function seaFounders(s: Sea, n = 5): Genome[] {
  const h: Home = { seed: s.seed, g: 1, air: 1, T: s.T, wet: 1, wind: 0, star: 5600, light: s.light }, base = founders(h, 'beast', n), R = new Rand((s.seed * 40503 + 17) >>> 0), w = ways(s), used: Drive[] = []; for (let i = 0; i < 6; i++) R.u();
  return base.map((g, i) => { const left = DRIVES.map(d => used.filter(u => u === d).length ? 0.12 * w[d] ** 2 : w[d] ** 2); let x = R.u() * left.reduce((a, b) => a + b, 0), k = 0; while (k < DRIVES.length - 1 && (x -= left[k]!) > 0) k++; const d = DRIVES[k]!; used.push(d); const b = g.beast!; b.sea = part(s, R, d); trunk(b, s, R); b.lamps = R.u() < WATER.lamps(s) ? 4 + Math.floor(22 * R.u()) : 0; b.eye = 0.09 + 0.09 * R.u(); b.plates = R.u() < 0.4 ? 0.4 + 0.6 * R.u() : 0; b.crest = R.u() < 0.3 ? R.u() : 0; b.feelers = R.u() < 0.3 ? 1 + Math.floor(2 * R.u()) : 0; return { ...g, id: `s${s.seed}.${i + 1}`, line: `s${s.seed}.${i + 1}`, beast: b }; });
}
/** One kind that is present. */
export interface Present { g: Genome; mass: number; /** Individuals under a square metre of sea. */ n: number; /** Usual number together. */ group: number; /** Rung of the web: 2 eats what grows, 3 eats those .. */ rung: number; pace: number; speed: number; hunted: number; notes: string[]; prey: string[] }
/** How well a body does at its trade here, 0..1. */
export function fitness(g: Genome, s: Sea, mass: number): number { const q = g.beast!.sea!, p = WATER.pace(s), slim = Math.max(...g.beast!.girth), quick = q.bell ? 0.1 : q.drive === 'wave' ? 0.55 + 0.45 * q.fork : q.drive === 'flap' ? 0.7 : q.drive === 'jet' ? 0.5 : 0.3, cost = 1 - 0.6 * Math.max(0, quick - 0.25 - p); let f = cost; if (q.eats === 'meat') f *= Math.exp(-(((quick - (0.2 + 0.75 * p)) / 0.45) ** 2)); if (q.drive === 'flap') f *= 1 - 0.8 * s.shelter; if (q.drive === 'row') f *= Math.exp(-Math.max(0, Math.log10(mass / 30)) * 0.4); if (q.bell) f *= 0.35 + 0.65 * (1 - p); if (s.roof) f *= 0.9; return clamp(f * (slim < 0.02 ? 0.5 : 1), 0, 1); }
/** Is it a sound body? Measured, never judged by eye: enough blade to push its drag along and not so much that it is all drag, parts that do not cut through each other, nothing so thin or so
 *  round that no outline is left at 64 px, and weight and push in balance about the middle. Limits OURS. */
export function sound(g: Genome): { ok: boolean; push: number; clash: number; shape: number; trim: number } {
  const b = g.beast!, q = b.sea!, r = Math.max(...b.girth), wet = Math.PI * r * r * b.deep, blade = q.bell ? 1 : q.fins.reduce((a, f) => a + (f.pair ? 2 : 1) * f.base * f.span * 0.5 * (1 + f.tip) / 1.3, 0) + q.rows * 2 * q.paddle ** 2 * q.blade * 0.5 + 0.5 * q.tail * q.tail + (q.drive === 'wave' ? 0.6 * r * b.deep : 0), push = blade / wet;
  let clash = 0; for (let i = 0; i < q.fins.length; i++) for (let j = 0; j < i; j++) { const f = q.fins[i]!, h = q.fins[j]!; if (f.pair !== h.pair && Math.abs(f.round) < 0.8 && Math.abs(h.round) < 0.8 || f.pair === h.pair) { const near = Math.abs(f.round - h.round) < (f.soft > 0.9 && h.soft > 0.9 ? 0.2 : 0.35), over = Math.min(f.at + f.base / 2, h.at + h.base / 2) - Math.max(f.at - f.base / 2, h.at - h.base / 2); if (near && over > 0) clash += over / Math.min(f.base, h.base); } } if (q.rows) clash += Math.max(0, q.blade * q.paddle * q.rows / 0.68 - 1.6); if (q.coil > 0.05) clash += Math.max(0, (r + Math.max(0, ...q.fins.map(f => f.span))) * 6.283 * q.coil - 1.7);
  const out = Math.max(r * b.deep, r, ...q.fins.map(f => f.span)), shape = q.bell ? Math.min(1, 0.5 + q.bell) : clamp(out / 0.12, 0, 1) * clamp(0.36 / r, 0, 1), trim = Math.abs(q.fins.filter(f => f.pair && f.soft < 0.9).reduce((a, f) => a + (f.at - 0.42) * f.span * f.base, 0)) / 0.06; return { ok: push > 2 && push < 22 && clash < 0.34 && shape > 0.85 && trim < 0.3, push, clash, shape, trim }; }
/** The food web. Kin of the founders at many sizes try for a living; food made here and food sinking in are passed up, a tenth at each rung, by who can swallow whom; a kind too rare to find a mate is gone. */
export function web(s: Sea, o: { lines?: number; rare?: number } = {}): Present[] {
  const R = new Rand((s.seed * 9176 + 5) >>> 0), sunk = WATER.sinks(s.depth), drift = s.grown * sunk + 0.5 * s.spring, crumbs = 0.35 * s.grown * WATER.sinks(s.depth + s.clear) + 0.5 * s.spring, turf = s.clear < 30 ? 1.6 * s.grown * smooth(0.002, 0.1, s.light) : 0; for (let i = 0; i < 5; i++) R.u();
  const tries: Genome[] = []; seaFounders(s, o.lines ?? 6).forEach(f => { for (let a = 0; a < 3; a++) { const fam = seaKin(f, a + 1, a ? 0.9 : 0.05); for (let c = 0; c < 3; c++) { const k = seaKin(fam, 10 + c, c ? 0.4 : 0.03), q = k.beast!.sea!; k.size = clamp(0.03 * 10 ** (2.75 * R.u() ** (0.9 + 0.3 * a)) * (q.bell ? 0.6 : 1), 0.02, 24); k.id = `${f.id}.${'abc'[a]}${c + 1}`; const v = R.u(); q.eats = q.bell ? 'drift' : k.size > 9 ? 'drift' : v < 0.35 ? 'drift' : v < 0.35 + 0.25 * smooth(40, 4, s.clear) ? (turf > 0.02 && R.u() < 0.6 ? 'turf' : 'crumbs') : 'meat'; if (sound(k).ok) tries.push(k); } } });
  for (const f of seaFounders(s, o.lines ?? 6)) { const q = f.beast!.sea!; if (q.bell || q.drive === 'row') continue; const k = seaKin(f, 40, 0.3); k.id = `${f.id}.g1`; k.size = 60 * R.u() ** 0.5; k.beast!.sea!.eats = 'drift'; k.beast!.sea!.coil = 0; if (sound(k).ok) tries.push(k); } // a great sifter in each line: `suit` cuts it to what food and breath can carry
  let hunted = new Map<string, number>(), out: Present[] = [];
  for (let round = 0; round < 3; round++) { // hunters shape the hunted, and the other way round: three passes settle it
    const all = tries.map(g => { const r = suit(g, s, hunted.get(g.id) ?? 0.3), pace = WATER.pace(s) * (r.g.beast!.sea!.bell ? 0.15 : 1); return { ...r, pace, f: fitness(r.g, s, r.mass), got: 0, eaten: 0, rung: 0, prey: [] as string[] }; }).filter(a => a.f > 0.12).sort((a, b) => a.mass - b.mass);
    const share = (food: number, who: typeof all): void => { const w = who.map(a => a.f * a.f * Math.exp(-(((Math.log10(a.mass) + 1) / 3.6) ** 2))), t = w.reduce((x, y) => x + y, 0); if (t > 0) who.forEach((a, i) => { const x = WATER.passes * food * w[i]! / t; a.got += x; a.rung += 2 * x; }); };
    share(drift, all.filter(a => a.g.beast!.sea!.eats === 'drift')); share(turf, all.filter(a => a.g.beast!.sea!.eats === 'turf')); share(crumbs, all.filter(a => a.g.beast!.sea!.eats === 'crumbs'));
    for (const prey of all) { if (prey.got <= 0) continue; prey.rung /= prey.got; const w = all.map(a => a.g.beast!.sea!.eats === 'meat' && a.mass > prey.mass * 3 ? a.f * a.f * WATER.bite(a.mass, prey.mass) : 0), t = w.reduce((x, y) => x + y, 0), taken = sat(t * 1.5) * (1 - 0.5 * prey.g.beast!.plates); prey.eaten = taken; if (t > 0) all.forEach((a, i) => { const e = WATER.passes * prey.got * taken * w[i]! / t; if (e > 0) { a.got += e; a.rung += e * (1 + prey.rung); if (w[i]! / t > 0.12) a.prey.push(prey.g.id); } }); }
    hunted = new Map(all.map(a => [a.g.id, a.eaten])); const sight = WATER.sight(s);
    // `got`, carbon a day a square metre, over what one body burns turns it into numbers
    out = all.map(a => { const q = a.g.beast!.sea!, n = a.got / WATER.burns(a.mass, s.T, a.pace), crowd = q.bell ? 3 : q.eats === 'meat' && a.mass > 5 ? 1.5 : 1 + 260 * a.eaten * sight * (1 - 0.7 * s.shelter) * (a.mass / 0.05) ** -0.45, L = a.g.size, re = 1.1e-6 * WATER.thick(s.T), beat = 2 * L ** -0.55 * (0.35 + 0.65 * a.pace), U = q.bell ? 0.15 * L ** 0.4 : Math.min(3.3 * 0.2 * L * beat, 0.03 * (6.28 * beat * 0.2 * L * L / re) ** (4 / 3) * re / L) * (q.drive === 'wave' ? 1 : q.drive === 'flap' ? 0.8 : 0.45); return { g: a.g, mass: a.mass, n, group: clamp(crowd, 1, 1500), rung: a.rung, pace: a.pace, speed: U, hunted: a.eaten, notes: a.notes, prey: a.prey }; }).filter(a => a.n > (o.rare ?? 1e-10)); }
  // near twins compete for one trade: the better one stays
  const trade = (a: Present): string => a.g.size > 12 ? 'great' : `${a.g.beast!.sea!.eats}${Math.round(Math.log10(a.mass) * 0.8)}`, best = new Map<string, Present>(); for (const a of out) { const t = trade(a), b = best.get(t); if (!b || a.n * a.mass > b.n * b.mass) best.set(t, a); } return [...best.values()].sort((a, b) => b.n * b.mass ** 0.6 - a.n * a.mass ** 0.6);
}
/** The record as words the painter reads. */
export function line(a: Present): string { const b = a.g.beast!, q = b.sea!, f = (...v: number[]): string => v.map(x => +x.toPrecision(5)).join(','), w: Record<string, string> = { id: a.g.id, seed: String(a.g.seed), L: f(a.g.size), mass: f(a.mass), n: f(a.n), group: f(a.group), rung: f(a.rung), pace: f(a.pace), speed: f(a.speed), hunted: f(a.hunted), girth: f(...b.girth), deep: f(b.deep), arch: f(b.arch), head: f(b.head, b.snout), eyes: f(b.eyes, b.eye), crest: f(b.crest), feelers: f(b.feelers), plates: f(b.plates), skin: f(b.skin.pale, b.skin.gloss, b.mark), lamps: f(b.lamps, q.lampAt), drive: f(DRIVES.indexOf(q.drive), q.waves, q.swing, q.level), fins: q.fins.map(x => f(x.at, x.base, x.span, x.sweep, x.round, x.tip, x.pair ? 1 : 0, x.soft, x.cut)).join(','), rows: f(q.rows, q.paddle, q.blade), arms: f(q.arms, q.armL, q.armR, q.armAt, q.club), tail: f(q.tail, q.fork), mouth: f(q.gape, q.sift), look: f(q.clear, q.silver, q.shade), coil: f(q.coil), chain: f(q.chain, q.lay), gill: f(q.gill), bell: f(q.bell, q.lobes, q.veils, q.threads), eats: f(['drift', 'crumbs', 'turf', 'meat'].indexOf(q.eats)), back: f(...q.dyes[0]!.flat()), belly: f(...q.dyes[1]!.flat()), film: f(...q.dyes[2]!.flat()), marks: f(q.marks, q.markSize), note: (a.notes.join('; ') || '-').replaceAll(' ', '_'), prey: a.prey.join('|') || '-' }; return Object.entries(w).map(([k, v]) => `${k}:${v}`).join(' '); }
/** Who lives there, a line each; with `tries` the first founding plan of so many seeds instead. */
export function asked(s: Sea, tries = 0): string {
  if (!tries) return web(s).map(line).join('\n');
  const out: string[] = [];
  for (let i = 1; out.length < tries; i++) { const g = seaFounders({ ...s, seed: i }, 1)[0]!; g.id = `seed${i}`; g.beast!.sea!.eats = i % 3 ? 'drift' : 'meat'; g.size = 1; if (!sound(g).ok) continue; const r = suit(g, s, 0.6); out.push(line({ g: r.g, mass: r.mass, n: 1, group: 1, rung: 2, pace: WATER.pace(s), speed: 0.5, hunted: 0.5, notes: r.notes, prey: [] })); }
  return out.join('\n');
}
