/**
 * Waves of a wind over small water, with the steepness that was measured (Cox and Munk 1954: mean square slope .003 + .00512 for each m/s), spread evenly over the logarithm of their length: cloud/cinematic-light,
 * light/water.rs `Waves::new`, number for number. body/heaps.wgsl (heaps_waves) adds them up.
 */
const TAU = 6.2831853, rnd = (i: number, k: number): number => { let n = Math.imul(i, 374761393) ^ Math.imul(k, 668265263) ^ 0x9e3779b9; n = Math.imul(n ^ n >>> 13, 1274126177); n = Math.imul(n ^ n >>> 16, 2246822519); return ((n ^ n >>> 15) >>> 0) / 4294967296; };
export const WAVES = 44, WAVE_WORDS = 5;
const TILE_M = 12, SHORT_M = 0.035, SEED = 11;
/** Of each: how many radians a metre along x and y, its slope, its phase, and how fast that turns, 1/s. `dir`: the way the wind blows, degrees. */
export function windWaves(wind: number, dir: number, longest: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(WAVES * WAVE_WORDS), part = (0.003 + 0.00512 * wind) / WAVES;
  for (let i = 0; i < WAVES; i++) {
    const len = SHORT_M * (longest / SHORT_M) ** ((i + rnd(i, SEED)) / WAVES), a = dir * Math.PI / 180 + 1.25 * (rnd(i, SEED + 1) + rnd(i, SEED + 2) - 1) * (len < 0.3 ? 1.6 : 1), k0 = TAU / len, q = TAU / TILE_M, on = (x: number) => len < TILE_M / 3 ? Math.round(x / q) * q : x, kx = on(k0 * Math.cos(a)), ky = on(k0 * Math.sin(a)), k = Math.hypot(kx, ky);
    out.set([kx, ky, Math.sqrt(2 * part), TAU * rnd(i, SEED + 3), Math.sqrt(9.81 * k + 7.3e-5 * k ** 3)], i * WAVE_WORDS);
  }
  return out;
}
