/**
 * The second pair of distances of a front map: where light first stops on
 * crafted gas (a), and where that gas ends again (b).
 *
 * The first map (front.ts) is built as if the pieces were not there, so the
 * natural walls keep every fold they have. Along a direction whose light meets
 * a piece at a:
 *   r < a   the cavity glows as before;
 *   at a    every photon the cavity has not used is used up in a skin of gas
 *           boiling off the piece, 0.12 of its radius thick (Henney+2005 [R]);
 *   a to b  shadow: the piece keeps its gas and nothing ionises it;
 *   r > b   light comes back round the piece, because the cluster is about 1 pc
 *           across and the cavity's own gas shines too.
 * Photons that come back are taken evenly from the whole region (`balance`), so
 * a region never shines more than its stars allow.
 *
 * Four numbers a texel, all times the covered share c so they filter: c ln(a / R0),
 * c ln(b / R0), c ln(piece radius / R0), c. R0 is the region's mean radius.
 */
import { C_II, MYR_S, octDecode, octEncode, octWrap, shellVolume, type FrontMap } from '../front';
import { PC_CM } from '../../gas/light/ionisation';
import { craftDensity, type CraftedGas, type CraftSample, type TileRead } from './index';

/** How long the light has been eating a piece, Myr [A]: what stands now has just been uncovered. */
export const CRAFT_BARE = 0.05;
/** The skin's depth over the piece's radius (front.ts CONVEX). */
export const SKIN = 0.12;
/** Rms radius of the cluster that lights the region, pc (hii-clusters.ts CLUSTER_PC), and the least light that comes back [A]. */
const SOURCE_PC = 1, SCATTERED = 0.12;
/** Most steps along one direction. */
export const CRAFT_STEPS = 160;

export interface CraftMap { n: number; /** c ln a, c ln b, c ln radius (each over R0), c. */ data: Float32Array; /** Region light over what it would be without the light that comes back. */ balance: number }

/** Share of the light that has come back, averaged from b to the front R. a: skin radius, rho: the piece's radius (pc). */
export function refill(a: number, b: number, rho: number, R: number) {
  const gap = R - b;
  if (gap <= 0) return 0;
  const reach = rho * a / Math.max(SOURCE_PC - rho, 0.02), x = gap / Math.max(reach, 1e-6);
  return SCATTERED + (1 - SCATTERED) * (1 - (1 - Math.exp(-x)) / x);
}

/** Share of a direction's cavity light made inside radius x R (closed form of front.ts's profile). */
export function lightWithin(K: number, w: number, x: number) {
  if (x <= w) return 0;
  if (x >= 1) return 1;
  return Math.exp(-K * (1 - x)) * x ** 3 * shellVolume(K * x, w / x) / Math.max(shellVolume(K, w), 1e-9);
}

/** Along one direction: a, b (pc), the piece's radius there and the covered share; c = 0 where the light gets through. */
export function craftRay(g: CraftedGas, tile: TileRead, d: readonly number[], width: number, meanR: number, nII: number, R: number, ids: readonly number[], out: Float64Array) {
  out.fill(0);
  let from = 1e9, to = 0;
  for (const i of ids) {
    const p = g.pieces[i]!, along = p.centre[0] * d[0]! + p.centre[1] * d[1]! + p.centre[2] * d[2]!;
    const off2 = p.centre[0] ** 2 + p.centre[1] ** 2 + p.centre[2] ** 2 - along * along, h2 = p.reach ** 2 - off2;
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
    const ion = nII * Math.max(r / meanR, 0.15) ** -1.5;
    if (s.n > ion) {
      // The front eats inward at cII sqrt(nII / n) (front.ts) for as long as the piece has stood bare.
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
    const d = octDecode((i + 0.5) / n, (j + 0.5) / n), t = nearest(m, d), R = m.R[t]!, solid = m.solid[t]! * (m.n / n) ** 2, used = m.absorbed[t]!;
    plain += solid * used;
    const ids: number[] = [];
    g.pieces.forEach((p, k) => {
      const l = Math.hypot(...p.centre);
      if (l <= p.reach || (p.centre[0] * d[0] + p.centre[1] * d[1] + p.centre[2] * d[2]) / l > Math.cos(Math.asin(p.reach / l))) ids.push(k);
    });
    if (!ids.length) continue;
    craftRay(g, tile, d, Math.sqrt(4 * Math.PI * solid), R0, m.nII, R, ids, ray);
    const c = ray[3]!, a = ray[0]!, b = ray[1]!, rho = ray[2]!;
    if (!(c > 0) || a >= R) continue;
    const o = 4 * (i + n * j);
    raw[o] = c * Math.log(a / R0); raw[o + 1] = c * Math.log(b / R0); raw[o + 2] = c * Math.log(rho / R0); raw[o + 3] = c;
    plain += solid * c * (1 - used);
    if (b < R) extra += solid * c * used * refill(a, b, rho, R) * (1 - lightWithin(m.K[t]!, m.w[t]!, b / R));
  }
  // One texel of smoothing, across the seams too: a ray stands for a patch, not a line.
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
