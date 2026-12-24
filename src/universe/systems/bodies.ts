/**
 * Sizes and temperatures from masses. Stars: rough powers of the main sequence, good to some 10 % (PRIOR), and giants from their light. Planets: the solid
 * laws of Seager et al. 2007 and an envelope after Lopez and Fortney 2014, as cloud/planet-discs-3 has them (interior.py), without its slow cooling.
 */
import * as det from '../det';
import { clamp, lg, smooth, ten } from './chance';
import { G, EARTH_KG, EARTH_M, SUN_K } from './record';

const pow = det.pow;
/** Radius (suns), temperature (K) of an ordinary star of this mass (suns). */
export function dwarf(m: number): { radius: number; temperature: number } {
  const light = m < .43 ? .23 * pow(m, 2.3) : m < 2 ? pow(m, 4) : m < 55 ? 1.4 * pow(m, 3.5) : 32000 * m;
  const r = m < 1 ? pow(m, .85) : pow(m, .6), t = SUN_K * pow(light / (r * r), .25);
  return t > 50000 ? { radius: Math.sqrt(light) * (SUN_K / 50000) ** 2, temperature: 50000 } : { radius: r, temperature: t };
}
/** Light at 0.62 um over the Sun's, by the Planck law, as the pictures have it. */
const planck = (t: number) => 1 / (det.exp(23205.9 / t) - 1);
export const redLight = (radius: number, temperature: number) => radius * radius * planck(temperature) / planck(SUN_K);
/** Longest life on the main sequence, Gyr. */
export const life = (m: number) => 10 * pow(m, -2.5);

/** A star with this red light and age: on the main sequence if one that bright still lives, or else a giant near the end of its life. */
export function starOf(light: number, ageGyr: number): { mass: number; radius: number; temperature: number } {
  const most = clamp(pow(10 / Math.max(ageGyr, 1e-3), .4), .5, 100), glow = (m: number) => { const d = dwarf(m); return redLight(d.radius, d.temperature); };
  if (light <= glow(most)) {
    let lo = .08, hi = most;
    for (let i = 0; i < 48; i++) { const m = (lo + hi) / 2; if (glow(m) < light) lo = m; else hi = m; }
    const m = (lo + hi) / 2, d = dwarf(m);
    // Fainter than the least star: that star, a little smaller.
    const k = Math.min(1, Math.sqrt(light / glow(m)));
    return { mass: m, radius: d.radius * k, temperature: d.temperature };
  }
  // Giants cool as they brighten: from 5000 K at 10 suns to 3600 K at 3000 (PRIOR). Heavy ones stay hotter.
  const t = clamp(5350 - 480 * lg(Math.max(light, 1)), 3500, 5200) + 900 * smooth(8, 30, most);
  return { mass: most, temperature: t, radius: Math.sqrt(light / redLight(1, t)) };
}

const curve = (m: number, [m1, r1, k1, k2, k3, f]: readonly number[]) => { const x = m / m1!; return f! * r1! * ten(k1! + lg(x) / 3 - k2! * pow(x, k3!)); };
const IRON = [5.8, 2.52, -.20949, .0804, .394, 1.015], ROCK = [10.55, 3.9, -.20945, .0799, .413, 1.036], WATER = [5.52, 4.43, -.20945, .0807, .375, 1.005];
/** Radius of a solid ball of m Earths, in Earths; shares of iron and water, the rest is rock. */
export function solid(m: number, iron: number, water: number): number {
  const cube = (c: readonly number[]) => { const r = curve(m, c); return r * r * r; };
  return (1 + .055 / (1 + m / .2)) * pow(iron * cube(IRON) + (1 - iron - water) * cube(ROCK) + water * cube(WATER), 1 / 3);
}
const HHE: readonly [number, number][] = [[-2, .55], [-1.5, .69], [-1, .82], [-.523, .93], [0, 1.03], [.6, 1.08], [1, 1.04], [1.6, .88], [2, .9]];
function hydrogen(m: number): number {
  const x = lg(m / 317.83);
  if (x <= -2) return .55 * 10.973;
  const i = HHE.findIndex(p => p[0] >= x);
  if (i < 0) return .9 * 10.973;
  const [a, ya] = HHE[i - 1]!, [b, yb] = HHE[i]!;
  return (ya + (yb - ya) * (x - a) / (b - a)) * 10.973;
}
/** Radius in Earths. `gas`: share of the mass in hydrogen and helium; iron and water: shares of the rest. `flux`: light over the Earth's. */
export function radiusOf(m: number, iron: number, water: number, gas: number, flux: number, warmth: number, ageGyr: number): number {
  const core = solid(m * (1 - gas), iron, water);
  if (gas <= 1e-5) return core;
  const skirt = 2.06 * pow(clamp(m, .8, 60), -.21) * pow(Math.min(gas, .2) / .05, .59) * pow(clamp(flux, 1e-3, 1000), .044) * pow(clamp(ageGyr, .1, 12) / 5, -.18);
  const pull = G * m * EARTH_KG / ((core + skirt) * EARTH_M) ** 2, skin = 9 * 1.380649e-23 * warmth / (3.886e-27 * pull) / EARTH_M;
  const thin = Math.min(core + skirt + Math.min(skin, 1), 4 * core);
  if (gas <= .2) return thin;
  const h = hydrogen(m), s = solid(m, iron, water), swollen = 4.94 * smooth(1000, 2300, warmth) * clamp(pow(m / 317.83, -.3), .6, 1.5);
  const giant = pow(gas * h * h * h + (1 - gas) * s * s * s, 1 / 3) + swollen, w = smooth(-1.609, -.693, det.log(gas));
  return gas >= .5 ? giant : det.exp(det.log(thin) * (1 - w) + det.log(giant) * w);
}
/** Mean over the orbit and the ball, K, of one that takes 1 - `back` of the light. `suns`: watts sent out over the Sun's; a in AU. */
export const balance = (suns: number, a: number, back: number, e: number) => 278.3 * pow(suns * (1 - back) / Math.sqrt(1 - e * e), .25) / Math.sqrt(a);
