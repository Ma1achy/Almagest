// @ts-nocheck
// The old makers' own text (cloud/architecture 3d05d7467, photoreal/tools/objects/buildings/sweep.ts): only where it imports from is changed, and it lies in a file of its own so that no two files load each other. Do not edit; ask it from outside.
// The profile of a slope that is not a plane, and the height it gives over the wall head.
import { cross, mix, sat } from './solid.ts';
import type { Roof } from './house/cover.ts';
export interface Shape {
  /** gable; hip; hipgable: hip below, small gable above */ form: 'gable' | 'hip' | 'hipgable';
  /** 0 straight, up to .8 hollow (steeper to the ridge), below 0 full-bellied */ curve: number; /** corners of the eaves turn up by this, m */ lift?: number;
  /** ends of the ridge stand above its middle, m */ saddle?: number; /** gables lean out at the top, m */ lean?: number;
  /** share of the slope that is hipped before the gable begins */ hipped?: number;
  /** the slope breaks: lower part takes share `at` of the run and `up` of the height */ knee?: { at: number; up: number }; /** 1: a round vault, 0: none */ bow?: number;
  /** height of the ridge's own wall of tiles, m, and what sits at its ends */ ridge?: number; ends?: 'none' | 'horn' | 'cross' | 'knob' | 'comb'; ridgeOf?: string; /** rafters shown under the eaves: spacing, m; 0 none */ rafters?: number; /** soffit and rafters */ under?: string; /** boards or other filling of the small gable */ gableOf?: string; /** thickness of the edge, m */ edge?: number }
export const slope = (S: Shape, t: number): number => { t = sat(t); if (S.knee) { const { at, up } = S.knee; return t < at ? up * (S.curve ? (1 - S.curve) * (t / at) + S.curve * (t / at) ** 2 : t / at) : up + (1 - up) * (t - at) / (1 - at); } const c = S.curve, a = (1 - c) * t + c * t * t, b = S.bow ?? 0; return b ? mix(a, Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)), b) : a; };
export interface Dim { T: number; peak: number; e0: number }
export const dim = (R: Roof, d: number): Dim => { const T = d / 2 + R.eaves, e0 = slope(R.shape!, R.eaves / T), rise = R.tan * d / 2; return { T, peak: rise / Math.max(0.2, 1 - e0), e0 }; };
export const turnUp = (R: Roof, w: number, d: number, x: number, y: number): number => { const L = R.shape!.lift ?? 0; if (!L) return 0; const V = R.shape!.form === 'gable' ? R.verge : R.eaves, q = Math.min(w, d) * 0.42 + R.eaves, a = sat(1 - Math.min(x + V, w + V - x) / q), b = R.shape!.form === 'gable' ? sat(1 - Math.min(y + R.eaves, d + R.eaves - y) / (d / 2 + R.eaves)) : sat(1 - Math.min(y + R.eaves, d + R.eaves - y) / q); return L * (L < 0 ? (a * b) ** 5 : (a * b) ** 2); };
/** Height over the wall head anywhere on the plan. */
export function shapeRise(R: Roof, w: number, d: number, x: number, y: number): number { const S = R.shape!, { T, peak, e0 } = dim(R, d), a = Math.min(y + R.eaves, d + R.eaves - y) / T; let t = a; if (S.form !== 'gable') { const b = Math.min(x + R.eaves, w + R.eaves - x) / T, g = S.form === 'hip' ? 1 : S.hipped ?? 0.5; if (b < g) t = Math.min(a, b); } const s = (2 * x / w - 1) ** 2; return peak * (slope(S, t) - e0) + (S.saddle ?? 0) * s * sat(t) + turnUp(R, w, d, x, y) - (R.sag ?? 0) * Math.sin(Math.PI * sat(x / w)) * sat(t); }
