/**
 * How high the thin disc's stars under 1 Gyr stand, and about which plane.
 *
 * They are born in the molecular gas with its vertical speed. Under 100 Myr
 * they keep it, and with it the molecular layer's height at their radius
 * (gas/vertical.ts) and its mid-plane, corrugation and all. Passing clouds then
 * heat them: 23.8 (t / 10 Gyr)^.445 km/s (Aumer & Binney 2009, arXiv
 * 0905.2512, table 6). Weighted by the light each age still gives, the group of
 * 100 Myr to 1 Gyr moves at 5.8 km/s near the Sun against the gas's 4.5. The
 * same heating is added to the gas's speed at other radii [assumed], and in
 * one pull a thin layer's height goes as its speed.
 * Near the Sun: z0 of 84 and 111 pc. Measured: 100 pc for A dwarfs (Bovy 2017,
 * arXiv 1704.05063, whose z_d is half of z0). Cepheids inside 8 kpc have a half
 * width at half density of 51 pc (Skowron+ 2019, arXiv 1806.10653), here 50
 * at 6 kpc, and flare outward as the atomic gas does.
 * Older stars, and those of 100 Myr on, have crossed the plane too often to
 * follow a ripple and keep the warp.
 */
import { evalDiscWarpZ, evalYoungMidplaneZ, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { isAccepted } from '../generator';
import { layerRipple, rippleHeight } from './gas/ripple';
import { dispersionH2, verticalAt } from './gas/vertical';
import { lightPerFormed } from './galaxy-model';
import { params as measured } from './data/params';

/** sech^2(z / z0) has an rms height of .9069 z0. */
export const SECH2_RMS = Math.PI / Math.sqrt(12);
/** Radii of the height table, scene units: i / 64. */
const ROWS = 1024;

/** Vertical speed of stars near the Sun by age, km/s (Aumer & Binney 2009). */
export const sigmaW = (ageGyr: number) => 23.831 * ((ageGyr + .001) / 10.001) ** .445;
/** (km/s)^2 that clouds have added to the gas's own by the ages of the 100 Myr-1 Gyr group, weighted by light. */
export const HEATED = (() => {
  let w = 0, v = 0;
  for (let i = 0; i < 90; i++) { const age = 105 + 10 * i, l = lightPerFormed(age); w += l; v += l * sigmaW(age / 1000) ** 2; }
  return Math.max(0, v / w - measured.mwSigma ** 2);
})();

/** The sech^2 heights, scene units, by radius: x of the stars under 100 Myr, y of those of 100 Myr to 1 Gyr. */
export function youngHeight(ctx: GalaxyStructureContext): (r: number) => readonly [number, number] {
  const t = ctx.gas?.tables?.vertical, g = ctx.gas?.tables?.profiles, k = ctx.gas?.kpcPerUnit ?? 1;
  // No gas layer solved: the share of the older disc's height that their speeds give (table 6, .4 and 5 Gyr).
  if (!t || !g) { const flat = .25 * Math.max(.01, ctx.params.thick); return () => [flat, flat]; }
  const rows = Array.from({ length: ROWS }, (_, i) => {
    const kpc = Math.max(i / 64, .01) * k, h = verticalAt(t, kpc).H2.rms / 1000 / k / SECH2_RMS;
    return [h, h * Math.sqrt(1 + HEATED / dispersionH2(kpc / g.r25, g) ** 2)] as const;
  });
  return r => {
    const u = Math.min(ROWS - 1.001, r * 64), i = Math.floor(u), a = rows[i]!, b = rows[i + 1]!;
    return [a[0] + (u - i) * (b[0] - a[0]), a[1] + (u - i) * (b[1] - a[1])];
  };
}

/** x mid-plane of the stars under 100 Myr, y of the older disc, z and w the heights of those under 100 Myr and of 100 Myr to 1 Gyr; at the points `at` gives. */
export function starLayers(ctx: GalaxyStructureContext | undefined, n: number, at: (i: number) => readonly [number, number], cell = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * n);
  if (!ctx) return out.fill(.01);
  const height = youngHeight(ctx);
  for (let i = 0; i < n; i++) {
    const [x, y] = at(i), r = Math.hypot(x, y), phi = Math.atan2(y, x);
    out[4 * i] = evalYoungMidplaneZ(ctx, r, phi, x, y) + layerRipple(ctx, r * ctx.units.kpcPerUnit, phi, cell);
    out[4 * i + 1] = evalDiscWarpZ(ctx, r, phi);
    out.set(height(r), 4 * i + 2);
  }
  return out;
}

/** The farthest any of those planes lies from z = 0 inside `radius`. */
export function layerReach(ctx: GalaxyStructureContext, radius: number): number {
  const start = ctx.warpStart ?? 1.25, dr = Math.max(0, Math.min(radius, 14.4) - start), w = ctx.params.warpStrength ?? 0;
  const c = ctx.corrugation, ripple = c?.amplitudePc ? c.amplitudePc * c.waves.length / 3 / 1000 / ctx.units.kpcPerUnit : 0;
  // Patches of a torn layer: four rms of the highest (gas/ripple.ts).
  let torn = 0;
  if (!isAccepted(ctx.params)) for (let i = 1; i <= 16; i++) torn = Math.max(torn, rippleHeight(ctx.gas?.tables, Math.min(radius, 14.4) * i / 16 * ctx.units.kpcPerUnit));
  return Math.max(0, w) * dr * dr / (1 + (ctx.warpLimit ?? .45) * dr * dr) + ripple + 4 * torn;
}

/** Texels a side of the march's face-on map of them. */
export const LAYER_MAP = 256;
export function starLayerFace(ctx: GalaxyStructureContext | undefined, half: number): Uint16Array<ArrayBuffer> {
  const n = LAYER_MAP, d = 2 * half / n;
  return toHalf(starLayers(ctx, n * n, i => [(i % n + .5) * d - half, (Math.floor(i / n) + .5) * d - half], d * (ctx?.units.kpcPerUnit ?? 1)));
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
