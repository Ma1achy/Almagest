/**
 * How high the thin disc's stars under 1 Gyr stand, and about which plane.
 *
 * They are born in the molecular gas with its vertical speed and keep it: the
 * vertical dispersion is 23.8 (t / 10 Gyr)^.445 km/s (Aumer & Binney 2009,
 * arXiv 0905.2512, table 6), 5.7 km/s at the .4 Gyr light-weighted age of the
 * 100 Myr-1 Gyr group against the molecular layer's own 5.5. In one pull equal
 * speeds reach equal heights, so all three groups take the molecular layer's
 * height at their radius (gas/vertical.ts): thin inside, flared outside.
 *
 * Under 100 Myr they also share the gas mid-plane, corrugation and all. Older
 * stars have crossed the plane too often to follow a ripple and keep the warp.
 */
import { evalDiscWarpZ, evalYoungMidplaneZ, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { verticalAt } from './gas/vertical';

/** sech^2(z / z0) has an rms height of .9069 z0. */
const SECH2_RMS = Math.PI / Math.sqrt(12);
/** Radii of the height table, scene units: i / 64. */
const ROWS = 1024;

/** The sech^2 height of the stars under 1 Gyr, scene units, by radius. */
export function youngHeight(ctx: GalaxyStructureContext): (r: number) => number {
  const t = ctx.gas?.tables?.vertical, k = ctx.gas?.kpcPerUnit ?? 1;
  // No gas layer solved: the share of the older disc's height that their speeds give (table 6, .4 and 5 Gyr).
  if (!t) { const flat = .25 * Math.max(.01, ctx.params.thick); return () => flat; }
  const rows = Float64Array.from({ length: ROWS }, (_, i) => verticalAt(t, Math.max(i / 64, .01) * k).H2.rms / 1000 / k / SECH2_RMS);
  return r => { const u = Math.min(ROWS - 1.001, r * 64), i = Math.floor(u); return rows[i]! + (u - i) * (rows[i + 1]! - rows[i]!); };
}

/** x mid-plane of the stars under 100 Myr, y of the older disc, z the height of those under 1 Gyr; at the points `at` gives. */
export function starLayers(ctx: GalaxyStructureContext | undefined, n: number, at: (i: number) => readonly [number, number]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * n);
  if (!ctx) return out.fill(.01);
  const height = youngHeight(ctx);
  for (let i = 0; i < n; i++) {
    const [x, y] = at(i), r = Math.hypot(x, y), phi = Math.atan2(y, x);
    out[4 * i] = evalYoungMidplaneZ(ctx, r, phi, x, y);
    out[4 * i + 1] = evalDiscWarpZ(ctx, r, phi);
    out[4 * i + 2] = height(r);
  }
  return out;
}

/** The farthest any of those planes lies from z = 0 inside `radius`. */
export function layerReach(ctx: GalaxyStructureContext, radius: number): number {
  const start = ctx.warpStart ?? 1.25, dr = Math.max(0, Math.min(radius, 14.4) - start), w = ctx.params.warpStrength ?? 0;
  const c = ctx.corrugation, ripple = c?.amplitudePc ? c.amplitudePc * c.waves.length / 3 / 1000 / ctx.units.kpcPerUnit : 0;
  return Math.max(0, w) * dr * dr / (1 + (ctx.warpLimit ?? .45) * dr * dr) + ripple;
}

/** Texels a side of the march's face-on map of them. */
export const LAYER_MAP = 256;
export function starLayerFace(ctx: GalaxyStructureContext | undefined, half: number): Uint16Array<ArrayBuffer> {
  const n = LAYER_MAP, d = 2 * half / n;
  return toHalf(starLayers(ctx, n * n, i => [(i % n + .5) * d - half, (Math.floor(i / n) + .5) * d - half]));
}

function toHalf(v: Float32Array): Uint16Array<ArrayBuffer> {
  const f = new Float32Array(1), u = new Uint32Array(f.buffer), out = new Uint16Array(v.length);
  for (let i = 0; i < v.length; i++) {
    f[0] = v[i]!;
    const b = u[0]!, e = ((b >>> 23) & 255) - 112, s = (b >>> 16) & 0x8000;
    out[i] = e <= 0 ? s | Math.round(Math.abs(f[0]!) * 2 ** 24) : s | Math.min(0x7bff, (e << 10 | (b >>> 13) & 1023) + ((b >>> 12) & 1));
  }
  return out;
}
