// source: cloud/living-places adea8756b living-ground/invent.ts
import * as det from '../../../../../core/math/det';
import type { Species } from '../grow';
import { SPECIES, dome, egg, spire } from './index';
import '../flora';
import { Rand, type Vector3, clamp, mix, sat, smooth } from '../kit';
import { from } from '../flora';
type Celsius = number;
type Kelvin = number;
type Radians = number;
type UnitShare = number;
export interface World {
  T: Celsius;
  swing?: Celsius;
  wet: UnitShare;
  wind?: UnitShare;
  fire?: UnitShare;
  browse?: UnitShare;
  g?: number;
  air?: number;
  star?: Kelvin;
  sun?: Radians;
}
export function traits(w: World, R: Rand): { size: number; toothed: boolean; evergreen: boolean; needle: boolean; H: number; crown: 'spire' | 'dome' | 'umbrella'; planks: number; spiny: boolean; bark: number; lai: number; thick: number; drip: boolean } {
  const g = w.g ?? 1, sw = w.swing ?? 12, dry = 1 - w.wet, cold = smooth(6, -2, w.T), hot = smooth(16, 25, w.T);
  // source: Wright et al. (2017)
  const size = 0.012 * det.exp(2.9 * smooth(0, 1, w.wet) * mix(0.55, 1, hot) + 0.5 * R.dir()[0]) * det.pow((w.air ?? 1), 0.25);
  // source: Wolfe, Wing & Greenwood (leaf-margin warmth slope 0.306)
  const smoothShare = sat((w.T - 1.14) / 30.6), toothed = R.u() > smoothShare, needle = R.u() < sat(0.9 * cold + 0.25 * smooth(12, 4, w.T)), evergreen = needle || R.u() < (hot * w.wet > 0.45 ? 0.9 : dry > 0.6 ? 0.65 : sw > 16 ? 0.05 : 0.3);
  // source: Greenhill buckling scaling H ~ g^-1/3, ESTIMATE
  const H = clamp((3 + 42 * smooth(0.1, 0.95, w.wet) * smooth(-9, 14, w.T)) * (0.45 + 0.75 * R.u()) * det.pow(g, -0.5) * (1 - 0.88 * (w.wind ?? 0)), 0.25, 110);
  const u = R.u(), low = smooth(0.9, 0.5, w.sun ?? 0.9), crown = u < low * 0.8 ? 'spire' : u < low * 0.8 + 0.55 * sat(hot + dry - 0.5) ? 'umbrella' : 'dome';
  return { size, toothed, evergreen, needle, H, crown, planks: hot * w.wet > 0.5 && H > 22 && R.u() < 0.5 ? 1 + 1.6 * R.u() : 0, spiny: R.u() < 0.75 * (w.browse ?? 0.3) * dry * 1.6, bark: 0.006 + 0.05 * (w.fire ?? 0) * R.u() + 0.012 * R.u(), lai: mix(1.6, 7.5, smooth(0.1, 0.8, w.wet)) * (0.8 + 0.4 * R.u()), thick: evergreen ? 0.95 : 0.6, drip: hot * w.wet > 0.6 };
}
export function invent(name: string, w: World, seed: number): Species {
  const R = new Rand(seed * 977 + 5), t = traits(w, R), g = w.g ?? 1, red = (w.star ?? 5800) < 4300, blue = (w.star ?? 5800) > 7000, base = t.needle ? (t.crown === 'spire' ? SPECIES.spruce! : SPECIES.pine!) : t.crown === 'umbrella' ? SPECIES.kapok! : SPECIES.maple!, u = (a: number, b: number) => a + (b - a) * R.u();
  const L = clamp(t.size, 0.008, 0.6), slim = u(0.16, 0.46), shape = t.needle ? 'needle' as const : R.u() < 0.22 ? 'feather' as const : R.u() < 0.14 ? 'fan' as const : (['ovate', 'spoon', 'lance', 'heart', 'obovate'] as const)[Math.floor(R.u() * 5)]!, H = t.H, D = det.pow(H, 1.12) * 0.020 * det.pow(g, 0.25) * u(0.8, 1.3), Rr = clamp(H * (t.crown === 'spire' ? 0.16 : t.crown === 'umbrella' ? 0.42 : 0.32) * u(0.8, 1.25) * det.pow(g, -0.1), 0.25, 16), tone = u(0.10, 0.36), hue = u(-0.12, 0.16), top: Vector3 = [tone * (1.06 + hue), tone, tone * (0.88 - hue)], area = shape === 'feather' ? 2.4 : 1, len = clamp(L * 3, 0.10, 0.45);
  return from(base, name, '', { H, D, R: Rr, base: t.crown === 'umbrella' ? u(0.5, 0.68) : t.crown === 'spire' ? u(0.05, 0.3) : u(0.2, 0.45), profile: t.crown === 'spire' ? spire : t.crown === 'umbrella' ? base.profile : R.u() < 0.5 ? dome : egg, limbs: Math.round(u(8, 18)), crook: u(0.15, 0.6) + 0.3 * (1 - w.wet), lead: t.crown === 'umbrella' ? 0.15 : u(0.2, 0.9), angle: [u(0.8, 1.35), u(0.35, 0.6)], clumps: Math.round(u(40, 95)), clump: u(0.17, 0.27), marks: Math.round(clamp(900 + 60 * Rr * Rr, 900, 8000)), even: u(0.3, 0.8), up: u(0.1, 0.6), sag: u(0, 0.6) * g, lai: t.lai, tip: clamp(0.0014 + L * 0.012, 0.0014, 0.007), hollow: u(0.05, 0.4), planks: t.planks || undefined, roots: t.planks ? 6 : Math.round(u(4, 9)), flare: 1.2 + 0.4 * (g - 1) + u(0, 0.3), folds: R.u() < 0.25 ? u(0.05, 0.25) : 0.02, stilts: undefined, bottle: 0, felt: w.wet < 0.35 ? u(0, 0.45) : 0, evergreen: t.evergreen, red: t.evergreen ? 0 : det.whole(R.u(), 2), gloss: t.drip ? u(0.14, 0.28) : u(0.3, 0.5), stems: H < 4 ? 8 : 1,
    leaf: { shape, L: L * area, W: shape === 'needle' ? 0.0018 : shape === 'fan' ? L : L * slim * (shape === 'feather' ? 1.7 : 0.62), lobes: shape === 'fan' ? 3 + 2 * Math.floor(R.u() * 3) : t.toothed ? 5 + Math.floor(R.u() * 5) : 0, deep: shape === 'feather' ? u(0.2, 0.42) : shape === 'fan' ? u(0.2, 0.75) : t.toothed ? u(0.06, 0.18) : 0, pairs: Math.round(u(4, 13)), fold: u(0.1, 0.35), curl: u(0.2, 0.7), stalk: u(0.05, 0.4), wave: u(0, 0.15), twice: false },
    shoot: { len, r: 0.0014 + L * 0.010, side: Math.round(u(2, 4)), angle: u(0.6, 0.95), part: 0.55, set: (['spiral', 'flat', 'pairs', 'spiral'] as const)[Math.floor(R.u() * 4)]!, gap: shape === 'needle' ? 0.0013 : clamp(L * slim * 0.75, 0.006, 0.07), lean: u(0.8, 1.1), level: u(0.35, 0.9), hang: t.drip ? u(0, 0.4) : 0, extra: t.spiny ? { kind: 'thorn', share: 0.9, size: 0.04 } : R.u() < 0.25 ? { kind: 'blossom', share: 0.35, size: u(0.006, 0.02) } : undefined },
    // source: Kiang et al. (2007)
    pigment: red ? { chl: u(12, 26), car: 6, ant: u(3, 20), brown: 0, dusk: 1, body: t.thick } : blue ? { chl: u(18, 30), car: u(18, 28), ant: u(0, 4), brown: 0.01, body: t.thick + 0.3 } : { chl: u(30, 66), car: u(8, 14), ant: u(0, 2), brown: 0.02, body: t.thick },
    bark: { kind: (['ridge', 'hide', 'flake', 'plate', 'peel', 'fibre'] as const)[Math.floor(R.u() * 6)]!, cell: clamp(D * 0.7, 0.2, 1.4), depth: Math.min(t.bark, D * 0.05), top, low: [top[0] * 0.38, top[1] * 0.36, top[2] * 0.34], odd: [top[0] * 1.25, top[1] * 1.2, top[2] * 1.15], moss: 0.45 * smooth(0.45, 0.9, w.wet), lichen: 0.5 }, niche: { T: w.T + u(-2, 2), dT: 5, wet: clamp(w.wet + u(-0.08, 0.08), 0, 1), dw: 0.18, shade: R.u() } });
}
export function people(tag: string, w: World, n: number, seed = 1): string[] { const out: string[] = []; for (let i = 0; i < n; i++) { const k = `${tag}-${i + 1}`; if (!SPECIES[k]) SPECIES[k] = invent(k, w, seed * 100 + i); out.push(k); } return out; }
