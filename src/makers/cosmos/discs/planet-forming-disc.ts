import { WITHIN_300_AU } from '../jets/pulses';
import type { Rim } from '../../../universe/births/grains';
import { slowWinds, type SlowWinds } from './slow-winds';
// source: photoreal/tools/objects/planet-discs-3, planet-discs-2/volume.py; au
export const NAMES = ('sig_s sig_m rs gam rd rin h100 flare rmap contrast turb corr wind rbreak tiltin tiltnode warp env cavw cavp cloud edgew seed time '
  + 'hm_ratio tau_in hin inner_rag inner_tilt inner_node env_rag halo gapmin rot tail fallr billow bsize snow1 snow2 snow3 snowd dcrop cutr cutw rag cell taper gapw1 gapw2 gapw3 gapd1 gapd2 gapd3 sand sandr settle warm mostmm alpha drift').split(' ');
export type Numbers = Readonly<Record<string, number>>;
// source: photoreal/tools/objects/planet-discs-2/sand.py (view), how far the grains of a millimetre reach over the gas; how many there are and how flat they lie is told by universe/births/grains.ts
const SAND: Numbers = { sand: 0, sandr: 0.85, settle: 0, mostmm: 2 };
export const BASE: Numbers = { sig_s: 4e-4, sig_m: 3.5e-3, rs: 50, gam: 1.0, rd: 110, rin: 0.1, h100: 7.5, flare: 0.2, rmap: 50, contrast: 1, turb: 0.6, corr: 0.10, wind: 0.0, cavw: 0.9, cavp: 0.62, edgew: 0.22, seed: 1,
  time: 0, hm_ratio: 0.8, tau_in: 1.5e-3, hin: 0.06, inner_rag: 0.5, env_rag: 0.8, halo: 0.0008, gapmin: 0.02, tail: 4.4, fallr: 250, billow: 0.24, bsize: 1.0, taper: 2.2, ...SAND };
// source: planet-discs-2/light.py (Scene.__init__)
export const BASE_2: Numbers = { sig_s: 1.5e-3, sig_m: 4e-3, rs: 50, gam: 1.0, rd: 130, rin: 0.1, h100: 9.5, flare: 0.18, rmap: 50, contrast: 1, turb: 0.32, corr: 0.28, wind: 5e-4, cavw: 0.9, cavp: 0.62, edgew: 0.35, seed: 1, time: 0, hm_ratio: 0.7, tau_in: 3e-3, hin: 0.10, inner_rag: 0.35, env_rag: 0.8, halo: 0.006, gapmin: 0.03, tail: 3.3, fallr: 250 };
export type FlowName = 'trio' | 'cavity' | 'heavy' | 'fed' | 'giants' | 'companion' | 'vortex';
// source: tools/studies/birth/pack-flows.py
export interface Flow { nr: number; nf: number; nt: number; nq: number; edge: number; cavity: boolean; planets: [number, number, number][]; rc: Float64Array; s: Float32Array; d: Float32Array; t: Float32Array }
// source: planet-discs-3/light.py (jet), the light in lines from within 300 au of the star, in suns; the other numbers where they are known, else births/infall.ts and jets/pulses.ts tell them. `rootAu`: half the length of the solved root
export interface BirthJet { readonly within300AuSuns: number; readonly speedKmPerS?: number; readonly lengthAu?: number; readonly rootAu?: number }
/** Where the light of a hot star near by strips a disc of its gas: au, in the axes of the disc. `photonsM2S`: those that can ionise. */
export interface BoiledFront { readonly frontAu: number; readonly tailAu: number; readonly discAu: number; readonly toHotStar: readonly number[]; readonly photonsM2S: number; readonly seed: number }
export interface Birth { kind: BirthKind; params: Numbers; flow?: FlowName; blur?: number; streams: readonly (readonly (readonly number[])[])[];
  lum: number; teff: number; rim?: Rim; r0: number; rmax: number; winds?: SlowWinds; jet?: BirthJet; front?: BoiledFront;
    second?: { wind: boolean } }

const RAD = Math.PI / 180;
export function streamer(land: number, phase: number, tilt: number, width: number, dens: number, sense = 1, spread = 1, n = 130): number[][] {
  const p = land * .75, c = Math.cos(tilt), s = Math.sin(tilt), a = phase + .9, first = [p, width, dens];
  return Array.from({ length: n }, (_, i) => {
    const r = land * .75 * Math.exp(.06 * i), nu = sense * Math.acos(Math.max(-1, Math.min(1, 2 * p / r - 1))) * spread, x = Math.cos(phase - nu), y = Math.sin(phase - nu);
    const u = x * Math.cos(a) + y * Math.sin(a), w = -x * Math.sin(a) + y * Math.cos(a), z = w * s, v = w * c;
    return [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a), z, first[i] ?? 0];
  });
}
// source: planet-discs-3/light.py (jet)
const JET: BirthJet = { within300AuSuns: 3e-4 };
const EDGE = { sig_s: 4e-3, sig_m: 1.2e-2, rs: 50, rd: 105, h100: 4.9, flare: 0.24, hin: 0.05, corr: 0.12 };
// source: ESTIMATE, .027 is that of two bright discs and too much for a common one: DSHARP data of HD 163296 and AS 209 (arXiv:1812.04040): .72 and .26 Jy at 1.25 mm, 101 and 121 pc, are 170 and 88 earths of dust at 22 K and 2.3 cm2/g, 2.5 and 2.9 parts in ten thousand of their stars; a hundred times as much gas. ESTIMATE: a tenth of the star where its own pull winds the arms (Kratter & Lodato 2016), a twentieth while gas still falls in
export const gasShareOf = (kind: BirthKind): number => kind === 'heavy' ? .1 : kind === 'young' || kind === 'infall' ? .05 : .027;
// source: arXiv:2001.05007 (Andrews 2020, section 2.4), most discs are stirred by .001 or less near their middle; ESTIMATE, by .01 while gas falls in, as arXiv:2412.07523 (Tazaki et al. 2025, section 6.1) needs for HH 30 and finds like the youngest discs
export const stirringOf = (kind: BirthKind): number => kind === 'young' || kind === 'infall' ? .01 : .001;
export const BIRTH_KINDS = ['heavy', 'young', 'giants', 'main', 'vortex', 'snow', 'companion', 'infall', 'broken', 'main-2', 'broken-2'] as const;
export type BirthKind = (typeof BIRTH_KINDS)[number];
type Make = Omit<Birth, 'kind' | 'streams' | 'r0' | 'rmax'> & Partial<Birth>;
// source: ESTIMATE, the flows of the second pass, main-2 and broken-2, were told by their colours alone; they are taken to be as strong as that of `main`
const MAKE: Record<BirthKind, () => Make> = {
  main: () => ({ params: { ...EDGE, rmap: 52, contrast: 2.2, billow: 0.20, seed: 3, inner_tilt: 0.05, inner_node: 1.0 }, flow: 'trio', blur: 4.5, lum: 1.2, teff: 4400, jet: JET }),
  giants: () => ({ params: { sig_s: 4e-3, sig_m: 1.2e-2, rs: 60, rd: 120, h100: 5.4, flare: 0.2, rmap: 64, contrast: 3.2, gapmin: 0.05, hin: 0.05, tau_in: 3e-5, dcrop: 34.0, rag: 0.9, billow: 0.36, seed: 33 }, flow: 'giants', lum: 1.0, teff: 4300 }),
  vortex: () => ({ params: { sig_s: 5e-3, sig_m: 1.2e-2, rs: 70, rd: 130, h100: 6.0, rmap: 78, contrast: 1.0, gapmin: 0.003, billow: 0.17, seed: 12, hin: 0.05, tau_in: 8e-4 }, flow: 'vortex', lum: 14.0, teff: 8800 }),
  snow: () => ({ params: { sig_s: 1.6e-3, sig_m: 6e-3, rs: 50, rd: 75, h100: 4.2, flare: 0.12, contrast: 0, snow1: 17.0, snow2: 42.0, snow3: 68.0, snowd: 0.97, billow: 0.22, corr: 0.08, seed: 8, inner_tilt: 0.05, inner_node: 2.2, hin: 0.07, tau_in: 3e-3, inner_rag: 0.15, edgew: 0.08, turb: 0.4 }, lum: 0.6, teff: 4000 }),
  companion: () => ({ params: { sig_s: 6e-3, sig_m: 1.2e-2, rs: 40, rd: 95, h100: 6.0, rmap: 46, contrast: 2.0, gapmin: 0.05, seed: 17, hin: 0.05, corr: 0.05, cutr: 88.0, cutw: 0.10, tau_in: 8e-4 }, flow: 'companion', lum: 8.0, teff: 7200 }),
  infall: () => ({ params: { sig_s: 8e-3, sig_m: 1.5e-2, rs: 70, rd: 135, h100: 6.6, rmap: 66, contrast: 1.2, cloud: 1.5e-10, env: 1.5e-9, cavw: 1.1, seed: 44, inner_tilt: 0.06, hin: 0.05, edgew: 0.4 }, flow: 'fed',
    streams: [streamer(170, 0.6, 0.45, 0.055, 6e-6), streamer(140, 3.6, -0.55, 0.040, 4e-6), streamer(240, 4.9, 0.75, 0.035, 3e-6)], lum: 6.0, teff: 6200, jet: JET }),
  heavy: () => ({ params: { sig_s: 8e-3, sig_m: 1.5e-2, rs: 60, rd: 125, h100: 5.9, rmap: 62, contrast: 1.3, seed: 21, hin: 0.05 }, flow: 'heavy', lum: 0.9, teff: 3900 }),
  broken: () => ({ params: { sig_s: 6e-3, sig_m: 1.2e-2, rs: 60, rd: 125, h100: 5.8, rmap: 80, contrast: 1.0, gapmin: 0.004, hin: 0.05, tau_in: 6e-4, rbreak: 36.0, tiltin: 68 * RAD, tiltnode: 0.5, seed: 34, corr: 0.12 }, flow: 'cavity', lum: 9.0, teff: 7600 }),
  'main-2': () => ({ params: { ...BASE_2, sig_s: 3e-4, sig_m: 3.5e-3, hm_ratio: 0.85, corr: 0.45, wind: 1.2e-3, tail: 3.0, inner_rag: 0.6, rs: 50, rd: 105, h100: 6.6, flare: 0.24, hin: 0.05, rmap: 52, contrast: 1.5, turb: 0.40, cloud: 3e-11, env: 0.0, inner_tilt: 0.07, inner_node: 1.0, seed: 3 }, flow: 'trio', lum: 1.2, teff: 4400, rmax: 9000, jet: JET, second: { wind: true } }),
  'broken-2': () => ({ params: { ...BASE_2, sig_s: 9e-4, sig_m: 3e-3, rs: 60, rd: 120, h100: 8.0, rmap: 85, contrast: 1.0, gapmin: 0.004, turb: 0.36, cloud: 1e-10, rbreak: 36.0, tiltin: 74 * RAD, tiltnode: 0.5, inner_tilt: 0.0, hin: 0.05, tau_in: 6e-4, seed: 33 }, flow: 'cavity', lum: 9.0, teff: 7600, rmax: 9000, jet: JET, second: { wind: false } }),
  young: () => ({ params: { sig_s: 2.5e-3, sig_m: 5e-3, rs: 70, rd: 130, h100: 9.5, rmap: 70, contrast: 1.0, turb: 0.35, env: 2.2e-8, cloud: 1.6e-9, cavw: 0.75, cavp: 0.66, env_rag: 1.0, fallr: 220, inner_tilt: 0.08, inner_node: 2.0, inner_rag: 0.6, seed: 44 }, flow: 'fed',
    streams: [streamer(190, 0.6, 0.55, 0.050, 6e-6), streamer(230, 4.9, 0.95, 0.045, 4e-6), streamer(300, 2.2, 0.35, 0.03, 5e-6)], lum: 2.5, teff: 4000, rmax: 9000, jet: { within300AuSuns: 2e-3, rootAu: 2160 } }),
};


export function birthOf(kind: BirthKind, params: Numbers = {}): Birth {
  const m = MAKE[kind]();
  return { kind, streams: [], r0: .7, rmax: 2500, ...m, ...m.jet && { winds: slowWinds(m.jet.within300AuSuns / WITHIN_300_AU, m.second?.wind) }, params: { ...m.params, ...params } };
}
export const recordOf = (b: Birth): number[] => { const all: Numbers = { ...BASE, ...b.params }; return NAMES.map(n => all[n] ?? 0); };
export const birthParameter = (b: Birth, name: string): number => b.params[name] ?? BASE[name] ?? 0;
export interface Cells { shape: [number, number, number]; octaves: number; by: [number, number, number] }

// source: The system at a moment: billows go on, the pattern turns with its planets, the tipped inner rim goes round in 16 years (planet-discs-2/clip.py). In steps of its frames, .625 years.
export function birthAt(b: Birth, years: number): Birth {
  const y = Math.round(years / .625) * .625;
  if (!y) return b;
  const om = 2 * Math.PI * birthParameter(b, 'rmap') ** -1.5;
  return { ...b, params: { ...b.params, time: birthParameter(b, 'time') + 2 * Math.PI * y, rot: birthParameter(b, 'rot') + om * y, inner_node: birthParameter(b, 'inner_node') + 2 * Math.PI * y / 16 } };
}
