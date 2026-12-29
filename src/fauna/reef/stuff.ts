// What living and dead surfaces under water are made of, in 16 bands of 20 nm from 400 to 700 nm. Never a colour: a base that reflects, two pigments that take light out,
// proteins that turn blue light green or red, and a glow of its own. draw/src/sea.rs multiplies them with the light that is left at that depth.
import { Scene } from '../../alien/old/living-ground/kit.ts';
export const BANDS = 16, LAM = Array.from({ length: BANDS }, (_, i) => 400 + 20 * i);
export type Spec = number[];
export const flat = (x: number): Spec => LAM.map(() => x);
export const band = (f: (l: number) => number): Spec => LAM.map(f);
const g = (l: number, m: number, w: number) => Math.exp(-0.5 * ((l - m) / w) ** 2), up = (l: number, m: number, w: number) => 1 / (1 + Math.exp(-(l - m) / w));
/** Spectrum through given points, straight between. */
export const pts = (...p: [number, number][]): Spec => band(l => { let i = 0; while (i < p.length - 2 && l > p[i + 1]![0]) i++; const [a, x] = p[i]!, [b, y] = p[i + 1]!, t = Math.min(1, Math.max(0, (l - a) / (b - a))); return x + (y - x) * t; });
export const plus = (a: Spec, b: Spec, k = 1): Spec => a.map((x, i) => x + k * b[i]!);
export const times = (a: Spec, k: number): Spec => a.map(x => x * k);

/** Pigments as the loss of light there and back (natural log). Peak places: chlorophyll a 435 and 675, c 460 and 635, peridinin 485 nm (Kuehl and others 1995, SEARCH).
 *  `algae` is set so that a coral on a pale skeleton throws back about 2.5 % at 400 to 500 nm and 8 % at 550 to 650 nm (Hochberg and others 2004, SEARCH). */
export const PIG = {
  algae: [3.2, 3.2, 3.2, 3.1, 3.05, 2.9, 2.65, 2.3, 2.05, 1.72, 1.7, 1.85, 1.78, 2.1, 2.2, 0.45] as Spec,
  /** Coralline red: phycoerythrin takes 500 to 570 nm. PRIOR in shape and strength. */
  pinkcrust: band(l => 1.15 * g(l, 440, 30) + 1.05 * g(l, 498, 16) + 1.45 * g(l, 545, 24) + 0.55 * g(l, 575, 14) + 0.35 * g(l, 625, 14) + 0.75 * g(l, 677, 12) + 0.15),
  red: band(l => 2.2 * g(l, 430, 50) + 2.2 * g(l, 500, 28) + 3.0 * g(l, 550, 30) + 1.0 * g(l, 620, 18) + 1.6 * g(l, 677, 13) + 0.35),
  brown: band(l => 2.7 * (1 - up(l, 555, 26)) + 2.1 + 1.0 * g(l, 675, 14) - 0.9 * up(l, 690, 5)),
  green: band(l => 3.3 * g(l, 435, 34) + 2.2 * g(l, 480, 18) + 2.6 * g(l, 672, 18) + 0.95 * g(l, 640, 22) + 0.45 * up(l, 585, 14) + 1.15),
  /** Host pigments that do not glow: what makes blue, purple and pink corals. */
  violet: band(l => 2.1 * g(l, 582, 26) + 0.7 * g(l, 545, 22) + 0.1), rose: band(l => 1.6 * g(l, 552, 28) + 0.55 * g(l, 500, 28)),
  yellow: band(l => 2.9 * (1 - up(l, 492, 11)) + 0.03), orange: band(l => 3.2 * (1 - up(l, 545, 13)) + 0.03), scarlet: band(l => 3.4 * (1 - up(l, 588, 9)) + 0.05), black: band(l => 3.0 - 0.6 * (l - 400) / 300), brownish: band(l => 2.4 - 1.7 * (l - 400) / 300),
  blue: band(l => 2.6 * up(l, 512, 14)), azure: band(l => 2.4 * up(l, 560, 14) + 0.25), none: flat(0),
};
export const BASE = { skeleton: pts([400, 0.70], [460, 0.78], [700, 0.86]), silver: flat(0.75), sand: pts([400, 0.32], [500, 0.46], [600, 0.56], [700, 0.62]), rock: pts([400, 0.26], [700, 0.40]), tissue: pts([400, 0.52], [700, 0.66]), basalt: pts([400, 0.055], [700, 0.075]), rust: pts([400, 0.06], [520, 0.10], [580, 0.24], [700, 0.40]), white: flat(0.80), dull: flat(0.5) };
/** Glowing proteins: take in over `ex`, give out over `em`. `yield`: share of what they are lit with that comes back; 0.04 to 0.06 is a strong living coral (Mazel 1997, SEARCH). */
export const glows = (peak: number, share: number, stokes = 26, w = 13): { ex: Spec; em: Spec } => { const em = band(l => g(l, peak, w) + 0.22 * g(l, peak + 32, 22)), s = em.reduce((a, b) => a + b, 0); return { ex: band(l => g(l, peak - stokes, 26) + 0.45 * g(l, peak - 70, 32)), em: em.map(x => share * x / s) }; };
export const FLUO = { none: { ex: flat(0), em: flat(0) }, cyan: glows(486, 0.04), green: glows(516, 0.05), orange: glows(580, 0.045, 24), red: glows(612, 0.04, 40) };

export interface Stuff { base?: Spec; p1?: Spec; p2?: Spec; fluo?: { ex: Spec; em: Spec }; glow?: Spec; /** Share of light a thin sheet lets through before its pigment. */ thin?: number; /** How far light creeps inside living tissue, m (transport length about 1 mm: Wangpraseurt and others 2016, SEARCH). */ mfp?: number; /** Share thrown back as by a mirror. */ mirror?: number; rough?: number; /** Gloss facing the surface. Wet tissue in water has next to none, since both bend light alike. */ f0?: number; bump?: number; /** Grain of the fine relief, 1/m. */ fine?: number; /** 0 grain, 1 fish scales, 2 turf, 3 ribbed blade, 4 small cups, 5 sand. */ skin?: number }
const TAB = new WeakMap<Scene, { name: string; s: Stuff }[]>();
/** Material number for a stuff in this scene. */
export function stuff(sc: Scene, name: string, s: () => Stuff): number { let t = TAB.get(sc); if (!t) TAB.set(sc, t = []); return sc.material('sea-' + name, () => { const v = s(); t!.push({ name, s: v }); return { kind: v.skin === 1 ? 11 : 10, refl: [0.3, 0.3, 0.3], nv: t!.length - 1, rough: v.rough ?? 0.8, f0: v.f0 ?? 0.001 }; }); }
export const table = (sc: Scene) => TAB.get(sc) ?? [];
export const record = (v: Stuff): number[] => [...(v.base ?? BASE.tissue), ...(v.p1 ?? PIG.none), ...(v.p2 ?? PIG.none), ...(v.fluo ?? FLUO.none).ex, ...(v.fluo ?? FLUO.none).em, ...(v.glow ?? PIG.none), v.thin ?? 0, v.mfp ?? 0, v.mirror ?? 0, v.rough ?? 0.8, v.f0 ?? 0.001, v.bump ?? 0.15, v.fine ?? 300, v.skin ?? 0];
/** Share of light thrown back, by band, for pigment amounts a and b. */
export const reflectance = (s: Stuff, a = 1, b = 0): Spec => LAM.map((_, i) => (s.base ?? BASE.tissue)[i]! * Math.exp(-(a * (s.p1 ?? PIG.none)[i]! + b * (s.p2 ?? PIG.none)[i]!)) * (1 - 0.75 * (s.thin ?? 0)) * (1 - (s.mirror ?? 0)));
