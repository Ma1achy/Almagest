import { GasParams } from '../../makers/galaxy/physics/dust/gas/rows';
import { GAS_MAP_R, GAS_MAP_PHI } from '../../makers/galaxy/physics/dust/gas/map-parts';
import { discContent, type V3, type VtContent } from './tree/residency';

/** Where the numbers of a galaxy's gas parameters stand; warm: rms height of warm HI in the first radial row. */
export const AT = { rMin: GasParams.float('geom', 'rMin'), lnSpan: GasParams.float('geom', 'lnSpan'), lifted: GasParams.float('misc', 'lifted'), warm: GasParams.float('profile') + 2,
  count: GasParams.float('clouds', 'count'), near: GasParams.float('clouds', 'near') } as const;

/** Radius of a galaxy's halo of dust, scene units. */
export const HALO_R = 5;
/** Height over its middle to which a layer of gas is followed, from the scale height of its lifted part. */
export const discThick = (lifted: number) => Math.max(8 * lifted, 0.05);

/** Union of the components' disc content in the system (world) frame, plus the halo ellipsoid. */
export function sceneContent(parts: { content: VtContent; R: number[]; s: number; c: V3 }[], halo: { c: V3; r: number; z: number } | null, cap: number): VtContent {
  const toCanon = (p: (typeof parts)[number], lo: V3, e: number): { lo: V3; e: number } => {
    const h = e / 2, mid = [lo[0] + h, lo[1] + h, lo[2] + h];
    const q = [0, 1, 2].map(r => (p.R[3 * r]! * (mid[0]! - p.c[0]) + p.R[3 * r + 1]! * (mid[1]! - p.c[1]) + p.R[3 * r + 2]! * (mid[2]! - p.c[2])) / p.s);
    const ext = [0, 1, 2].map(r => (Math.abs(p.R[3 * r]!) + Math.abs(p.R[3 * r + 1]!) + Math.abs(p.R[3 * r + 2]!)) * h / p.s);
    const m = Math.max(...ext);
    return { lo: [q[0]! - m, q[1]! - m, q[2]! - m], e: 2 * m };
  };
  const inHalo = (lo: V3, e: number) => {
    if (!halo) return false;
    const d = [0, 1, 2].map(k => Math.max(lo[k]! - halo.c[k]!, 0, halo.c[k]! - lo[k]! - e));
    return (d[0]! * d[0]! + d[1]! * d[1]!) / (halo.r * halo.r) + d[2]! * d[2]! / (halo.z * halo.z) < 1;
  };
  return {
    holds: (lo, e) => inHalo(lo, e) || parts.some(p => { const b = toCanon(p, lo, e); return p.content.holds(b.lo, b.e); }),
    level: (lo, e) => Math.min(cap, Math.max(-64, ...parts.map(p => { const b = toCanon(p, lo, e); return p.content.holds(b.lo, b.e) ? p.content.level(b.lo, b.e) : -64; }))),
    full: () => parts.length > 1,
  };
}

export function haloHeight(agnStrength: number) {
  const t = Math.min(1, Math.max(0, agnStrength / .04));
  return 1.15 + 1.10 * (t * t * (3 - 2 * t));
}

export function gasContent(P: Float32Array, rMax: number, midplane: (r0: number, r1: number) => readonly [number, number]) {
  const rowAt = (r: number) => {
    const u = Math.log(Math.max(r, 1e-9) / P[AT.rMin]!) / P[AT.lnSpan]!, x = Math.min(Math.max(u * 64 - .5, 0), 63);
    const j = Math.min(Math.floor(x), 62), f = x - j;
    return P[AT.warm + 8 * j]! + f * (P[AT.warm + 8 * (j + 1)]! - P[AT.warm + 8 * j]!);
  };
  return discContent({
    rMin: P[AT.rMin]!, lnSpan: P[AT.lnSpan]!, nR: GAS_MAP_R, nPhi: GAS_MAP_PHI, rMax, heights: r => ({ warm: rowAt(r), lifted: P[AT.lifted]! }),
    haloZ: discThick(P[AT.lifted]!), haloR: 0, midplane, coarse: -64 });
}
