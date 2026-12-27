/**
 * Where a galaxy's planetary nebulae are, how big and how bright. Sources and tags: docs/objects/dying-stars.md.
 */
import { stellarBudget } from '../galaxy-model';
import { SCENE_RD } from '../../../../core/math/dynamics-units';
import { evalDiscWarpZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { mix, nebulaClass, rnd, PN_MAX_PC, type NebulaKind } from './shape';

/** Nebulae per solar mass of stars: 3.4-4.8e-7 [M], the local density over the local surface density. */
export const PN_PER_MSUN = 4.1e-7;
/** Exponential heights, kpc: bipolar nebulae come from heavier, younger stars [R]. */
export const PN_HEIGHT: Record<NebulaKind, number> = { bipolar: 0.285, round: 0.424, elliptical: 0.424, multipolar: 0.424 };
/**
 * Bright end of the [O III] 5007 luminosity function, cut on M31 alone: apparent cut-off 20.17 (Ciardullo+1989)
 * and 20.2 +- 0.1 (Merrett+2006) [S, search extracts], mean 20.185; distance 773 kpc (24.44 mag); foreground
 * dimming at 5007 A 0.21 mag (E(B-V) 0.062) [U]. The usual -4.54 comes from a fit to many galaxies.
 */
export const PN_M31 = { apparent: 20.185, modulus: 24.44, dimming: 0.21 };
export const PN_CUTOFF = PN_M31.apparent - PN_M31.modulus - PN_M31.dimming;
/** N(M) ~ e^(0.307 M) (1 - e^(3 (M* - M))) (M31, Bhattacharya+2019 [R]). */
export const PNLF_SLOPE = 0.307;
/** Magnitudes the function spans: with 24,000 nebulae this leaves 2,300 in the top 2.5 (1000-2500 expected) [A]. */
export const PNLF_SPAN = 8;
const TEN_PC = 4 * Math.PI * (10 * 3.0856776e18) ** 2;
/** erg/s of an absolute 5007 magnitude (m = -2.5 log F - 13.74). */
export const o3Lum = (M: number) => TEN_PC * 10 ** (-(M + 13.74) / 2.5);

/** Integral of the luminosity function from the cut-off to x mag below it. */
export const pnlfCount = (x: number) => Math.expm1(PNLF_SLOPE * x) / PNLF_SLOPE + Math.expm1((PNLF_SLOPE - 3) * x) / (3 - PNLF_SLOPE);
/** Magnitudes below the cut-off that a share u (0-1) of all nebulae outshine. */
export function pnlfMag(u: number) {
  const want = u * pnlfCount(PNLF_SPAN);
  let lo = 0, hi = PNLF_SPAN;
  for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (pnlfCount(x) < want) lo = x; else hi = x; }
  return (lo + hi) / 2;
}
/** H-alpha of a nebula of radius r pc, erg/s: log S = -3.63 log r - 5.34 (Frew+2016 [R]). Younger than 0.03 pc they are still opaque [A]. */
export function haLum(r: number, scatterDex = 0) {
  const x = Math.max(r, 0.03);
  return 4 * Math.PI ** 2 * (x * 3.0856776e18) ** 2 * 10 ** (-3.63 * Math.log10(x) - 5.34 + scatterDex);
}
/** 28 % scatter in distance at the measured slope, as scatter in log S. */
const HA_SCATTER = 3.63 * Math.log10(1.28) / 2;

const normal = (s: number, k: number) => Math.sqrt(-2 * Math.log(rnd(s, k))) * Math.cos(2 * Math.PI * rnd(s, k + 1));

/** Floats per nebula: x, y, z (scene units), radius (pc), L(5007), L(H-alpha), L(6584) (erg/s), star (Lsun, r band). */
export const PN_FLOATS = 8;
/** bulge: 1 for those of the bulge, else 0. */
export interface PnPopulation { count: number; data: Float32Array; ids: Uint32Array; bulge: Uint8Array }

export function planetaryNebulae(ctx: GalaxyStructureContext): PnPopulation {
  const { stellarMass, bulgeFraction } = stellarBudget(ctx.params), kpc = ctx.gas?.kpcPerUnit ?? ctx.units.kpcPerUnit;
  const count = Math.min(200000, Math.round(stellarMass * PN_PER_MSUN)), seed = mix((ctx.params.seed >>> 0) ^ 0x504e);
  const data = new Float32Array(count * PN_FLOATS), ids = new Uint32Array(count), bulge = new Uint8Array(count), rank = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const id = ids[i] = mix(seed + i), s = mix(id ^ 0x51), u = (k: number) => rnd(s, k), { radiusPc, kind } = nebulaClass(id), o = i * PN_FLOATS;
    let x: number, y: number, z: number;
    if (u(0) < bulgeFraction) {
      bulge[i] = 1;
      // Hernquist profile of the potential's bulge scale, cut at one disc length, flattened to 0.7 [A].
      const q = Math.sqrt(u(1) * 0.694), r = 0.2 * SCENE_RD * q / (1 - q), c = 2 * u(2) - 1, f = 2 * Math.PI * u(3), h = r * Math.sqrt(1 - c * c);
      x = h * Math.cos(f); y = h * Math.sin(f); z = 0.7 * r * c;
    } else {
      let r = 0;
      for (let k = 0; k < 8; k++) { r = -Math.log(u(10 + 2 * k) * u(11 + 2 * k)); if (r < 5.5) break; r = 1.7; }
      r *= SCENE_RD; const f = 2 * Math.PI * u(3); x = r * Math.cos(f); y = r * Math.sin(f);
      z = evalDiscWarpZ(ctx, r, f) + (u(4) < 0.5 ? -1 : 1) * -Math.log(u(5)) * PN_HEIGHT[kind] / kpc;
    }
    const off = normal(s, 30) * HA_SCATTER, ha = haLum(radiusPc, off), old = radiusPc / PN_MAX_PC;
    const n2 = ha * Math.min(2.5, (kind === 'bipolar' ? 1.1 : 0.45) * 10 ** (0.3 * normal(s, 32)));
    // Central stars: a few Lsun in red light, fading as they cool [A].
    data.set([x, y, z, radiusPc, 0, ha, n2, 8 * 10 ** (-1.3 * old + 0.3 * normal(s, 34))], o);
    // Brightest in [O III]: the brightest in hydrogen, with 0.3 dex of excitation scatter [A].
    rank[i] = -Math.log10(ha) - 0.3 * normal(s, 36);
  }
  const order = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => rank[a]! - rank[b]!);
  order.forEach((i, k) => { data[i * PN_FLOATS + 4] = o3Lum(PN_CUTOFF + pnlfMag((k + 0.5) / count)); });
  return { count, data, ids, bulge };
}
