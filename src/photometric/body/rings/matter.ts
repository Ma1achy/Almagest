/**
 * Rings told as bands of matter: where a band lies, how deep it is, what its grains are made of and how large they are. No band has a colour of its own; it follows from the light
 * that solid matter takes on its way through a grain (`sends`, stones) and from how a grain finer than the light's wave scatters it (`scatters`, dust). For every ringed world.
 */
import { interp, LAM, noise, step, type Rings, type Sheet } from './systems';

/** Light taken a mm inside solid matter, at AT um, and how it bends light. PRIOR: orders of magnitude and shape from the known colours of the pure substances, no measured tables. */
const AT = [.40, .465, .55, .61, .69] as const;
const MATTER = {
  // Metres of clear ice are turquoise: it takes a little red.
  ice: { takes: [1.0e-5, 1.0e-5, 6.0e-5, 2.6e-4, 6e-4], bends: 1.31 },
  // Salts of iron in ice: red, and some blue.
  iron: { takes: [.16, .055, .004, .30, .6], bends: 1.5 },
  rust: { takes: [90, 60, 9, .9, .5], bends: 2.6 },
  tar: { takes: [38, 30, 20, 14, 11], bends: 1.65 },
  rock: { takes: [4.6, 3.6, 2.3, 1.6, 1.4], bends: 1.6 },
  // Rock salt that radiation has turned blue: its colour centres take yellow and red.
  salt: { takes: [40, 60, 3300, 11000, 9000], bends: 1.54 },
} as const satisfies Record<string, { takes: readonly number[]; bends: number }>;
export type Matter = keyof typeof MATTER;
export type Mix = Partial<Record<Matter, number>>;
/** `from`, `to`: planet radii. `depth`: square to the ring. `parts`: shares of the volume. `grain`: mm, of stones; um where `dusty`. `grooves`: unevenness. `soft`: how wide its ends are, radii. */
export interface Band { from: number; to: number; depth: number; parts: Mix; grain: number; dusty?: true; grooves?: number; soft?: readonly [number, number] }
export interface BandedRing { bands: readonly Band[]; seed: number; /** A thin dusty band that small moons pull into kinks and strands: its radius and width. */ kinked?: readonly [number, number] }

const each = (parts: Mix) => Object.entries(parts) as [Matter, number][];
export const taken = (parts: Mix): number[] => LAM.map(l => each(parts).reduce((a, [m, v]) => a + v * Math.exp(interp(l, AT, MATTER[m].takes.map(Math.log))), 0));
/** Share of light that a stone sends back: many crossings of its grains, each with a loss inside (Hapke 1981, closed form). */
export const sends = (parts: Mix, mm: number): number[] => taken(parts).map(k => { const g = Math.sqrt(Math.max(1 - Math.exp(-1.6 * k * mm), 0)); return (1 - g) / (1 + 2 * g); });
/** How strongly fine dust scatters (van de Hulst's anomalous diffraction; Rayleigh's law under a third of a wave), times the share it keeps: over the strongest colour, 0 to 1. */
export function scatters(parts: Mix, um: number): number[] {
  const n = each(parts).reduce((a, [m, v]) => a + v * MATTER[m].bends, 0) / each(parts).reduce((a, [, v]) => a + v, 0), q = (l: number) => { const r = 4 * Math.PI * um * (n - 1) / l; return 2 - 4 / r * Math.sin(r) + 4 / r ** 2 * (1 - Math.cos(r)); };
  const k = taken(parts), out = LAM.map((l, i) => { const x = um / l, own = x < .35 ? q(um / .35) * (x / .35) ** 4 : q(l); return own * Math.exp(-2 * k[i]! * 1e-3 * um); }), most = Math.max(...out); return out.map(x => x / most);
}
const L = LAM.length;
/** A band's depth at a radius. Its unevenness is wide in dust, and wide and fine in stones. */
function depthAt(b: Band, x: number, seed: number): number {
  const [a, z] = b.soft ?? [.004, .004], g = b.grooves ?? .3;
  return b.depth * step(x, b.from, a / 1.5) * step(-x, -b.to, z / 1.5) * Math.exp(g * (.7 * noise(x / (b.dusty ? .13 : .022), seed, 3, .7) + (b.dusty ? 0 : .5 * noise(x / .0035, seed + 40, 5, .7))));
}
/** Stones in one sheet, with the dust that lies among them; dust of its own kind in up to two more. */
export function banded(r: BandedRing, km: number, n = 65536): Rings {
  const kinds = new Map<string, Band[]>(), stones = r.bands.filter(b => !b.dusty); for (const b of r.bands) if (b.dusty) { const k = JSON.stringify([b.parts, b.grain]); kinds.set(k, [...kinds.get(k) ?? [], b]); }
  if (kinds.size > 2) throw new Error('A ring holds two kinds of dust at most');
  const sheet = (list: readonly Band[], size: number, dust: 0 | 1, wDust: number[]): Sheet => {
    const lo = Math.min(...list.map(b => b.from - 2 * (b.soft?.[0] ?? .004))), hi = Math.max(...list.map(b => b.to + 2.4 * (b.soft?.[1] ?? .004))), dr = (hi - lo) / (size - 1), tau = new Float64Array(size), w = new Float64Array(size * L), own = list.map(b => dust ? wDust : sends(b.parts, b.grain));
    for (let i = 0; i < size; i++) { const x = lo + dr * i; list.forEach((b, k) => { const t = depthAt(b, x, r.seed + 100 * k); tau[i]! += t; for (let l = 0; l < L; l++) w[i * L + l]! += t * own[k]![l]!; }); for (let l = 0; l < L; l++) w[i * L + l] = Math.min(Math.max(w[i * L + l]! / Math.max(tau[i]!, 1e-30), 0), .97); }
    return { r0: lo, dr, tau, w, dust: new Float64Array(size).fill(dust), thick: dust ? .03 : 0, wDust };
  };
  return { name: 'banded', km, sheets: [sheet(stones, n, 0, LAM.map(() => 1)), ...[...kinds.values()].map(b => sheet(b, 4096, 1, scatters(b[0]!.parts, b[0]!.grain)))], kind: r.kinked ? 5 : 0, par: [r.kinked?.[0] ?? 0, r.kinked?.[1] ?? 0, 0, 0], power: 3.09, surge: .5 };
}
/** Of Erid, the world of the rock people at 40 Eridani (Project Hail Mary, Andy Weir): our own bands, after the look of the film's. */
export const ERID: BandedRing = { seed: 40, kinked: [1.787, .003], bands: [
  { from: 1.235, to: 1.272, depth: .5, parts: { ice: .999, iron: .001 }, grain: 620, grooves: .25, soft: [.018, .008] }, { from: 1.275, to: 1.36, depth: .105, parts: { ice: .9995, iron: .0005 }, grain: 420, grooves: .9 }, { from: 1.36, to: 1.455, depth: .135, parts: { ice: .9996, iron: .0004 }, grain: 260, grooves: .7 },
  { from: 1.463, to: 1.475, depth: .3, parts: { ice: 1 }, grain: .4, grooves: .1, soft: [.003, .003] }, { from: 1.482, to: 1.58, depth: .09, parts: { ice: .9995, iron: .0004, tar: .0001 }, grain: 200, grooves: .8, soft: [.003, .03] }, { from: 1.56, to: 1.66, depth: .035, parts: { rock: .4, ice: .6 }, grain: .3, grooves: .6, soft: [.01, .03] },
  { from: 1.7855, to: 1.7885, depth: .45, parts: { rust: .05, ice: .95 }, grain: .16, grooves: 0, soft: [.0008, .0008] }, { from: 1.8, to: 1.95, depth: .1, parts: { rock: .45, rust: .002, ice: .548 }, grain: .16, grooves: .9, soft: [.03, .006] }, { from: 1.9, to: 1.9035, depth: .16, parts: { ice: 1 }, grain: .4, grooves: 0, soft: [.001, .001] },
  { from: 1.95, to: 2, depth: .16, parts: { ice: .9993, iron: .0005, tar: .0002 }, grain: 160, grooves: .6 }, { from: 2, to: 2.105, depth: .5, parts: { ice: .999, iron: .001 }, grain: 560, grooves: .4, soft: [.012, .02] }, { from: 2.105, to: 2.2, depth: .16, parts: { ice: .999, iron: .001 }, grain: 700, grooves: .6, soft: [.004, .05] },
  { from: 2.02, to: 2.42, depth: .062, parts: { salt: 1 }, grain: .1, dusty: true, grooves: .45, soft: [.1, .7] },
] };
