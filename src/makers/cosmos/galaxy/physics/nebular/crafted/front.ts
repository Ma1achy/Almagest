// source: Henney+2005 [R], photoevaporating skin thickness 0.12 of the piece radius.
import * as det from '../../../../../../core/math/det';
import { octDecode, octEncode, octWrap } from '../regions/octa';
import { C_II, MYR_S, shellVolume, type FrontMap } from '../regions/front';
import { PC_CM } from '../../gas/light/ionisation';
import { craftDensity, type CraftedGas, type CraftSample, type TileRead } from './index';

// source: ESTIMATE, bare exposure time (Myr)
export const CRAFT_BARE = 0.05;
export const SKIN = 0.12;
// source: hii-clusters.ts CLUSTER_PC; ESTIMATE for scattered floor
const SOURCE_PC = 1, SCATTERED = 0.12;
export const CRAFT_STEPS = 160;

export interface CraftMap { n: number;   data: Float32Array;   balance: number }

export function refill(a: number, b: number, rho: number, R: number) {
  const gap = R - b;
  if (gap <= 0) return 0;
  const reach = rho * a / Math.max(SOURCE_PC - rho, 0.02), x = gap / Math.max(reach, 1e-6);
  return SCATTERED + (1 - SCATTERED) * (1 - (1 - det.exp(-x)) / x);
}

export function lightWithin(K: number, w: number, x: number) {
  if (x <= w) return 0;
  if (x >= 1) return 1;
  return det.exp(-K * (1 - x)) * det.whole(x, 3) * shellVolume(K * x, w / x) / Math.max(shellVolume(K, w), 1e-9);
}

export function craftRay(g: CraftedGas, tile: TileRead, d: readonly number[], width: number, meanR: number, nII: number, R: number, ids: readonly number[], out: Float64Array) {
  out.fill(0);
  let from = 1e9, to = 0;
  for (const i of ids) {
    const p = g.pieces[i]!, along = p.centre[0] * d[0]! + p.centre[1] * d[1]! + p.centre[2] * d[2]!;
    const off2 = det.whole(p.centre[0], 2) + det.whole(p.centre[1], 2) + det.whole(p.centre[2], 2) - along * along, h2 = det.whole(p.reach, 2) - off2;
    if (h2 <= 0 || along + Math.sqrt(h2) <= 0) continue;
    from = Math.min(from, Math.max(along - Math.sqrt(h2), 0.02 * meanR)); to = Math.max(to, along + Math.sqrt(h2));
  }
  to = Math.min(to, 1.6 * R);
  if (from >= to) return out;
  const s: CraftSample = { n: 0, radius: 1, gap: 0 }, P = [0, 0, 0], bare = CRAFT_BARE * MYR_S * C_II / PC_CM;
  let r = from, eaten = 0, a = 0, b = 0, rho = 0;
  for (let k = 0; k < CRAFT_STEPS && r < to; k++) {
    P[0] = d[0]! * r; P[1] = d[1]! * r; P[2] = d[2]! * r;
    craftDensity(g, tile, P, width * r, s, ids);
    const dr = Math.min(Math.max(s.gap, 0.5 * width * r, (to - from) / (3 * CRAFT_STEPS)), to - r);
    const ion = nII * det.pow(Math.max(r / meanR, 0.15), -1.5);
    if (s.n > ion) {
      const x = Math.sqrt(s.n / ion) * dr;
      if (!a && eaten + x >= bare) { a = r + dr * (bare - eaten) / x; rho = s.radius; }
      eaten += x;
      if (s.n > 4 * ion) b = r + dr;
    }
    r += dr;
  }
  if (!a) return out;
  const x = Math.min(1, (eaten / bare - 1) / 0.6), c = x * x * (3 - 2 * x);
  out[0] = a; out[1] = Math.max(b, a); out[2] = rho; out[3] = c;
  return out;
}

export function buildCraftMap(m: FrontMap, g: CraftedGas, tile: TileRead, n = m.n): CraftMap {
  const N = n * n, raw = new Float32Array(4 * N), ray = new Float64Array(4), R0 = m.meanR;
  let plain = 0, extra = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const d = octDecode((i + 0.5) / n, (j + 0.5) / n), t = nearest(m, d), R = m.R[t]!, solid = m.solid[t]! * det.whole((m.n / n), 2), used = m.absorbed[t]!;
    plain += solid * used;
    const ids: number[] = [];
    g.pieces.forEach((p, k) => {
      const l = det.hypot(...p.centre);
      if (l <= p.reach || (p.centre[0] * d[0] + p.centre[1] * d[1] + p.centre[2] * d[2]) / l > det.cos(det.asin(p.reach / l))) ids.push(k);
    });
    if (!ids.length) continue;
    craftRay(g, tile, d, Math.sqrt(4 * Math.PI * solid), R0, m.nII, R, ids, ray);
    const c = ray[3]!, a = ray[0]!, b = ray[1]!, rho = ray[2]!;
    if (!(c > 0) || a >= R) continue;
    const o = 4 * (i + n * j);
    raw[o] = c * det.log(a / R0); raw[o + 1] = c * det.log(b / R0); raw[o + 2] = c * det.log(rho / R0); raw[o + 3] = c;
    plain += solid * c * (1 - used);
    if (b < R) extra += solid * c * used * refill(a, b, rho, R) * (1 - lightWithin(m.K[t]!, m.w[t]!, b / R));
  }
  const data = new Float32Array(4 * N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const [p, q] = octWrap(i + x, j + y, n), w = (x ? 0.2 : 0.6) * (y ? 0.2 : 0.6);
    for (let c = 0; c < 4; c++) data[4 * (i + n * j) + c]! += w * raw[4 * (p + n * q) + c]!;
  }
  return { n, data, balance: plain / Math.max(plain + extra, 1e-12) };
}
function nearest(m: FrontMap, d: readonly number[]) {
  const [u, v] = octEncode(d), n = m.n;
  return Math.min(n - 1, Math.floor(u * n)) + n * Math.min(n - 1, Math.floor(v * n));
}
