/**
 * Discs in which planets form, as records: photoreal/tools/objects/planet-discs-3 (`BASE` of disc.py, `make`, `bodies` of scenes.py, `streamer` of planet-discs-2/volume.py), line by line.
 * Every system has its own cause: a solved flow of gas and sand, ice fronts, or gas still falling. Lengths in au, right-handed axes with the disc's pole last.
 */
import { seededBirth, seedOfSheet } from './seeded';

/** Places in the record, the order of `K` in core/src/disc.rs. */
export const NAMES = ('sig_s sig_m rs gam rd rin h100 flare rmap contrast turb corr wind rbreak tiltin tiltnode warp env cavw cavp cloud edgew seed time '
  + 'hm_ratio tau_in hin inner_rag inner_tilt inner_node env_rag halo gapmin rot tail fallr billow bsize snow1 snow2 snow3 snowd dcrop cutr cutw rag cell').split(' ');
export type Numbers = Readonly<Record<string, number>>;
export const BASE: Numbers = { sig_s: 4e-4, sig_m: 3.5e-3, rs: 50, gam: 1.0, rd: 110, rin: 0.1, h100: 7.5, flare: 0.2, rmap: 50, contrast: 1, turb: 0.6, corr: 0.10, wind: 0.0, cavw: 0.9, cavp: 0.62, edgew: 0.22, seed: 1,
  time: 0, hm_ratio: 0.8, tau_in: 1.5e-3, hin: 0.06, inner_rag: 0.5, env_rag: 0.8, halo: 0.0008, gapmin: 0.02, tail: 4.4, fallr: 250, billow: 0.24, bsize: 1.0 };
/** First values of the second pass (`Scene.__init__` of planet-discs-2/light.py). */
export const BASE_2: Numbers = { sig_s: 1.5e-3, sig_m: 4e-3, rs: 50, gam: 1.0, rd: 130, rin: 0.1, h100: 9.5, flare: 0.18, rmap: 50, contrast: 1, turb: 0.32, corr: 0.28, wind: 5e-4, cavw: 0.9, cavp: 0.62, edgew: 0.35, seed: 1, time: 0, hm_ratio: 0.7, tau_in: 3e-3, hin: 0.10, inner_rag: 0.35, env_rag: 0.8, halo: 0.006, gapmin: 0.03, tail: 3.3, fallr: 250 };
export type FlowName = 'trio' | 'cavity' | 'heavy' | 'fed' | 'giants' | 'companion' | 'vortex' | 'chain' | 'arms' | 'late';
/** A solved flow as tools/birth/pack-flows.py packed it. `planets`: radius, mass over the star's, angle. */
export interface Flow { nr: number; nf: number; nt: number; nq: number; edge: number; cavity: boolean; planets: [number, number, number][]; rc: Float64Array; s: Float32Array; d: Float32Array; t: Float32Array }
/** One system. `streams`: tails of gas (streamer). `planets`: whether those of the flow are drawn, each with its own small disc. `other`: a second star where the flow has it. */
export interface Birth { kind: BirthKind; params: Numbers; flow?: FlowName; blur?: number; streams: readonly (readonly (readonly number[])[])[]; planets: boolean; other?: { lum: number; teff: number };
  lum: number; teff: number; rim: number; r0: number; rmax: number; wind: number; /** Its jet: line light in suns, au in a unit of the flow. */ jet?: { lum: number; unit: number };
  /** Drawn by the second pass (planet-discs-2): its own law of lumps, painted jet and wind, and share of the star shown in visible light and beyond. */ second?: { /** Its light over that of `main-2`; how wide at the disc, how it opens, au between knots, reach. */ jet: boolean | { light: number; shape?: readonly [number, number, number, number] }; wind: boolean; shown: readonly [number, number]; /** Octaves of lumps finer than the grid, near the eye. */ fine?: number } }

const RAD = Math.PI / 180;
/** A parabolic free-fall path (zero energy) that touches the disc plane at distance `land` au. */
export function streamer(land: number, phase: number, tilt: number, width: number, dens: number, sense = 1, spread = 1, n = 130): number[][] {
  const p = land * .75, c = Math.cos(tilt), s = Math.sin(tilt), a = phase + .9, first = [p, width, dens];
  return Array.from({ length: n }, (_, i) => {
    const r = land * .75 * Math.exp(.06 * i), nu = sense * Math.acos(Math.max(-1, Math.min(1, 2 * p / r - 1))) * spread, x = Math.cos(phase - nu), y = Math.sin(phase - nu);
    const u = x * Math.cos(a) + y * Math.sin(a), w = -x * Math.sin(a) + y * Math.cos(a), z = w * s, v = w * c;
    return [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a), z, first[i] ?? 0];
  });
}
/** The jet of the views with one: 3e-4 suns in lines within 300 au, 10 au a unit (light.py, jet). */
const JET = { lum: 3e-4, unit: 10 } as const;
const EDGE = { sig_s: 4e-3, sig_m: 1.2e-2, rs: 50, rd: 105, h100: 4.9, flare: 0.24, hin: 0.05, corr: 0.12 };
export const BIRTH_KINDS = ['heavy', 'young', 'giants', 'main', 'vortex', 'snow', 'companion', 'infall', 'broken', 'main-2', 'broken-2', 'heavy-2', 'young-2', 'gap-2', 'surface-2', 'seed-1', 'seed-2', 'seed-3', 'seed-4', 'seed-5', 'seed-6', 'seed-7', 'seed-8', 'seed-9', 'seed-10'] as const;
export type BirthKind = (typeof BIRTH_KINDS)[number];
type Make = Omit<Birth, 'kind' | 'streams' | 'planets' | 'rim' | 'r0' | 'rmax' | 'wind'> & Partial<Birth>;
const near = (jet: boolean) => ({ jet, wind: false, shown: [.02, .005], fine: 3 } as const);
const MAKE: Record<BirthKind, () => Make> = {
  // Three planets of unequal mass: two gaps that differ, one wake that carries.
  main: () => ({ params: { ...EDGE, rmap: 52, contrast: 2.2, billow: 0.20, seed: 3, inner_tilt: 0.05, inner_node: 1.0 }, flow: 'trio', blur: 4.5, planets: true, lum: 1.2, teff: 4400, jet: JET }),
  // Two heavy planets share one wide gap.
  giants: () => ({ params: { sig_s: 4e-3, sig_m: 1.2e-2, rs: 60, rd: 120, h100: 5.4, flare: 0.2, rmap: 64, contrast: 3.2, gapmin: 0.05, hin: 0.05, tau_in: 3e-5, dcrop: 34.0, rag: 0.9, billow: 0.36, seed: 33 }, flow: 'giants', planets: true, lum: 1.0, teff: 4300 }),
  // An edge that rolled up: sand in one crescent.
  vortex: () => ({ params: { sig_s: 5e-3, sig_m: 1.2e-2, rs: 70, rd: 130, h100: 6.0, rmap: 78, contrast: 1.0, gapmin: 0.003, billow: 0.17, seed: 12, hin: 0.05, tau_in: 8e-4 }, flow: 'vortex', lum: 14.0, teff: 8800, rim: 0.15 }),
  // A calm old disc: water, CO and N2 fronts.
  snow: () => ({ params: { sig_s: 1.6e-3, sig_m: 6e-3, rs: 50, rd: 75, h100: 4.2, flare: 0.12, contrast: 0, snow1: 17.0, snow2: 42.0, snow3: 68.0, snowd: 0.97, billow: 0.22, corr: 0.08, seed: 8, inner_tilt: 0.05, inner_node: 2.2, hin: 0.07, tau_in: 3e-3, inner_rag: 0.15, edgew: 0.08, turb: 0.4 }, lum: 0.6, teff: 4000 }),
  // A second star pulls two arms and cuts the edge.
  companion: () => ({ params: { sig_s: 6e-3, sig_m: 1.2e-2, rs: 40, rd: 95, h100: 6.0, rmap: 46, contrast: 2.0, gapmin: 0.05, seed: 17, hin: 0.05, corr: 0.05, cutr: 88.0, cutw: 0.10, tau_in: 8e-4 }, flow: 'companion', other: { lum: 0.05, teff: 3300 }, lum: 8.0, teff: 7200, rim: 0.15 }),
  // Tails of gas land on it and stir it.
  infall: () => ({ params: { sig_s: 8e-3, sig_m: 1.5e-2, rs: 70, rd: 135, h100: 6.6, rmap: 66, contrast: 1.2, cloud: 1.5e-10, env: 1.5e-9, cavw: 1.1, seed: 44, inner_tilt: 0.06, hin: 0.05, edgew: 0.4 }, flow: 'fed',
    streams: [streamer(170, 0.6, 0.45, 0.055, 6e-6), streamer(140, 3.6, -0.55, 0.040, 4e-6), streamer(240, 4.9, 0.75, 0.035, 3e-6)], lum: 6.0, teff: 6200, rim: 0.2, jet: JET }),
  // Its own weight breaks it into arms.
  heavy: () => ({ params: { sig_s: 8e-3, sig_m: 1.5e-2, rs: 60, rd: 125, h100: 5.9, rmap: 62, contrast: 1.3, seed: 21, hin: 0.05 }, flow: 'heavy', lum: 0.9, teff: 3900 }),
  // The inner disc has tipped over: two shadows.
  broken: () => ({ params: { sig_s: 6e-3, sig_m: 1.2e-2, rs: 60, rd: 125, h100: 5.8, rmap: 80, contrast: 1.0, gapmin: 0.004, hin: 0.05, tau_in: 6e-4, rbreak: 36.0, tiltin: 68 * RAD, tiltnode: 0.5, seed: 34, corr: 0.12 }, flow: 'cavity', planets: true, lum: 9.0, teff: 7600, rim: 0.15 }),
  // The second pass's disc with three planets, and its tipped one.
  'main-2': () => ({ params: { ...BASE_2, sig_s: 3e-4, sig_m: 3.5e-3, hm_ratio: 0.85, corr: 0.45, wind: 1.2e-3, tail: 3.0, inner_rag: 0.6, rs: 50, rd: 105, h100: 6.6, flare: 0.24, hin: 0.05, rmap: 52, contrast: 1.5, turb: 0.40, cloud: 3e-11, env: 0.0, inner_tilt: 0.07, inner_node: 1.0, seed: 3 }, flow: 'trio', planets: true, lum: 1.2, teff: 4400, rmax: 9000, second: { jet: true, wind: true, shown: [.02, .005] } }),
  'broken-2': () => ({ params: { ...BASE_2, sig_s: 9e-4, sig_m: 3e-3, rs: 60, rd: 120, h100: 8.0, rmap: 85, contrast: 1.0, gapmin: 0.004, turb: 0.36, cloud: 1e-10, rbreak: 36.0, tiltin: 74 * RAD, tiltnode: 0.5, inner_tilt: 0.0, hin: 0.05, tau_in: 6e-4, seed: 33 }, flow: 'cavity', planets: true, lum: 9.0, teff: 7600, rim: 0.15, rmax: 9000, second: { jet: false, wind: false, shown: [.02, .005] } }),
  // The second pass's heavy disc, and its star being born, with a jet three times as bright.
  'heavy-2': () => ({ params: { ...BASE_2, sig_s: 9e-4, sig_m: 3e-3, rs: 60, rd: 125, h100: 8.0, rmap: 62, contrast: 1.1, turb: 0.42, cloud: 2.5e-10, inner_tilt: 0.02, seed: 21 }, flow: 'heavy', lum: 0.9, teff: 3900, rmax: 9000, second: { jet: true, wind: false, shown: [.02, .005] } }),
  'young-2': () => ({ params: { ...BASE_2, sig_s: 2.5e-3, sig_m: 5e-3, rs: 70, rd: 130, h100: 9.5, rmap: 70, contrast: 1.0, turb: 0.5, env: 2.0e-8, cloud: 1.6e-9, cavw: 0.8, cavp: 0.66, env_rag: 1.0, fallr: 220, inner_tilt: 0.08, inner_node: 2.0, inner_rag: 0.6, warp: 0.05, tiltnode: 1.0, seed: 44 }, flow: 'fed',
    streams: [streamer(190, 0.6, 0.55, 0.050, 6e-6), streamer(150, 3.4, -0.75, 0.035, 5e-6), streamer(230, 4.9, 0.95, 0.045, 4e-6), streamer(300, 2.2, 0.35, 0.03, 5e-6)], lum: 2.5, teff: 4000, rim: 0.25, rmax: 9000, second: { jet: { light: 3, shape: [2.0, .014, 60, 1800] }, wind: true, shown: [.02, .005] } }),
  // Its close views (final.py, gap): a planet in the gap it cleared, and low over the surface.
  'gap-2': () => { const m = MAKE['broken-2'](); return { ...m, params: { ...m.params, tiltin: .06, cloud: 3e-11, turb: .42, corr: .4 }, second: near(false) }; },
  'surface-2': () => { const m = MAKE['main-2'](); return { ...m, params: { ...m.params, cloud: 2e-11, wind: 6e-4 }, second: near(true) }; },
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`seed-${i + 1}`, () => seededBirth(seedOfSheet(i + 1)).birth])) as Record<`seed-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}`, () => Make>,
  // Still falling together.
  young: () => ({ params: { sig_s: 2.5e-3, sig_m: 5e-3, rs: 70, rd: 130, h100: 9.5, rmap: 70, contrast: 1.0, turb: 0.35, env: 2.2e-8, cloud: 1.6e-9, cavw: 0.75, cavp: 0.66, env_rag: 1.0, fallr: 220, inner_tilt: 0.08, inner_node: 2.0, inner_rag: 0.6, seed: 44 }, flow: 'fed',
    streams: [streamer(190, 0.6, 0.55, 0.050, 6e-6), streamer(230, 4.9, 0.95, 0.045, 4e-6), streamer(300, 2.2, 0.35, 0.03, 5e-6)], lum: 2.5, teff: 4000, rim: 0.25, rmax: 9000, jet: { lum: 2e-3, unit: 36 } }),
};


export function birthOf(kind: BirthKind, params: Numbers = {}): Birth {
  const m = MAKE[kind]();
  return { kind, streams: [], planets: false, rim: .12, r0: .7, rmax: 2500, wind: 1, ...m, params: { ...m.params, ...params } };
}
/** All numbers of a record in the order of NAMES. */
export const recordOf = (b: Birth): number[] => { const all: Numbers = { ...BASE, ...b.params }; return NAMES.map(n => all[n] ?? 0); };
export const at = (b: Birth, name: string): number => b.params[name] ?? BASE[name] ?? 0;
/** Planets at the places the flow has them, with their own discs (radius, au). */
export interface Young { pos: [number, number, number]; disc: number; hill: number }
export function bodies(b: Birth, f: Flow, disc = .33): Young[] {
  const rmap = at(b, 'rmap'), rot = at(b, 'rot');
  return f.planets.map(([a, q, p]) => ({ pos: [a * rmap * Math.cos(p + rot), a * rmap * Math.sin(p + rot), 0], disc: disc * a * rmap * Math.cbrt(q / 3), hill: a * rmap * Math.cbrt(q / 3) }));
}
/** Cells: radius, latitude, azimuth; octaves of the billows; cells of each in the coarse copy. `whole`: that of the kept pictures (views.py, FULL). `first`: a quick one that stands until the whole one is made. */
export interface Cells { shape: [number, number, number]; octaves: number; by: [number, number, number] }
export const CELLS: Record<'whole' | 'first', Cells> = { whole: { shape: [648, 160, 768], octaves: 5, by: [9, 4, 16] }, first: { shape: [324, 80, 384], octaves: 4, by: [6, 3, 8] } };
/** Kinds whose kept picture had a grid of its own. */
export const OWN_SHAPE: Partial<Record<BirthKind, Cells['shape']>> = { broken: [504, 320, 768], 'main-2': [900, 192, 768], 'broken-2': [900, 192, 768], 'heavy-2': [900, 192, 768], 'young-2': [900, 192, 768], 'gap-2': [900, 192, 768], 'surface-2': [900, 192, 768] };
export const cellsOf = (b: Birth, which: 'whole' | 'first'): Cells => ({ ...CELLS[which], ...which === 'whole' && (OWN_SHAPE[b.kind] || b.kind.startsWith('seed-')) ? { shape: OWN_SHAPE[b.kind] ?? [600, 144, 512] as const } : {} }) as Cells;
