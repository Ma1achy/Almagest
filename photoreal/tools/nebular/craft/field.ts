// The scene's dust field without allocations: dust-field.wgsl gamer_sum / gamer_phi as the shader reads them, for whole pictures.
import type { SceneDust } from '../../../src/photometric/physics/gas/birthplace';
import { GAMER_BAND, GAMER_BANDS, GAMER_DEFAULTS, GAMER_K, GAMER_LACUNARITY, GAMER_OCTAVE_RMS, GAMER_OFFSETS, GAMER_ROTATIONS, gamerDrive, gamerLevel, gamerLut, gamerNoise, gamerSpectrum, LUT_N, LUT_ZMAX } from '../../../src/photometric/physics/dust/gamer';

/** Per-band lag of the last pair() call. */
export const lagOut = { lag: 0, wide: 1 };
/** Points are the galaxy's own; the pattern hangs on the warped midplane. */
export function fastField(p: SceneDust) {
  const shear = p.turn;
  const { f, band } = gamerSpectrum(GAMER_DEFAULTS, p.ratio), lut4 = gamerLut(GAMER_DEFAULTS, p.ratio), lut = new Float64Array(lut4.length / 4);
  for (let i = 0; i < lut.length; i++) lut[i] = lut4[4 * i]!;
  const M = new Float64Array(12 * GAMER_K);
  for (let k = 0; k < GAMER_K; k++) {
    for (let i = 0; i < 9; i++) M[12 * k + i] = GAMER_ROTATIONS[k]![i]! * f[k]! / p.topPeriod;
    for (let i = 0; i < 3; i++) M[12 * k + 9 + i] = 17 * GAMER_OFFSETS[k]![i]! + 31 * p.phase[i]!;
  }
  void GAMER_LACUNARITY;
  const age = f.map(x => Math.max(x, 1) ** (-2 / 3));
  const c2 = p.core * p.core;
  const one = (wx: number, wy: number, up: number, footprint: number, ln?: Float64Array) => {
    const wz = up - p.plane(wx, wy), r2 = wx * wx + wy * wy, radius = Math.sqrt(r2), own = shear?.(radius);
    const theta = (own ? own[0] : 0.5 * Math.log((r2 + c2) / c2)) * p.shear, g = (own ? own[1] : r2 / (r2 + c2)) * p.shear;
    const z = wz * p.vertical, fp0 = footprint / p.topPeriod;
    let log = 0;
    for (let b = 0; b < GAMER_BANDS; b++) {
      let sum = 0, un = 0, driven = 0;
      for (let k = b * GAMER_BAND; k < (b + 1) * GAMER_BAND; k++) {
        const gk = g * age[k]!, fp = fp0 * Math.max(0.5 * (Math.abs(gk) + Math.sqrt(4 + gk * gk)), p.vertical);
        const t = Math.min(1, Math.max(0, (fp * f[k]! - 0.25) / 0.25)), w = 1 - t * t * (3 - 2 * t), a = band[k]! * gamerDrive(b, radius, p.drive ?? [0, 0], f[k]!), o = 12 * k;
        driven += a * a;
        un += (1 - w * w) * a * a;
        if (w <= 0) continue;
        const cs = Math.cos(theta * age[k]!), sn = Math.sin(theta * age[k]!), x = cs * wx - sn * wy, y = sn * wx + cs * wy;
        sum += w * a * gamerNoise(M[o]! * x + M[o + 1]! * y + M[o + 2]! * z + M[o + 9]!, M[o + 3]! * x + M[o + 4]! * y + M[o + 5]! * z + M[o + 10]!, M[o + 6]! * x + M[o + 7]! * y + M[o + 8]! * z + M[o + 11]!);
      }
      sum /= GAMER_OCTAVE_RMS * Math.sqrt(driven);
      const su = Math.min(1, Math.sqrt(un / driven));
      if (ln) ln[b] = 0;
      if (su >= 1) break;
      const u = Math.min(LUT_N - 1, Math.max(0, Math.sqrt(Math.min(Math.abs(sum + gamerLevel(GAMER_DEFAULTS, b)), LUT_ZMAX) / LUT_ZMAX) * LUT_N - 0.5)), v = su * (LUT_N - 1);
      const i = Math.min(LUT_N - 2, Math.floor(u)), j = Math.min(LUT_N - 2, Math.floor(v)), fu = u - i, fv = v - j, o = LUT_N * (j + LUT_N * b) + i;
      const was = log;
      log += (1 - fv) * (lut[o]! + fu * (lut[o + 1]! - lut[o]!)) + fv * (lut[o + LUT_N]! + fu * (lut[o + LUT_N + 1]! - lut[o + LUT_N]!));
      if (ln) ln[b] = log - was;
    }
    return Math.exp(log);
  };
  const A = new Float64Array(4), B = new Float64Array(4);
  return Object.assign(one, { pair: (x: number, y: number, z: number, fine: number, wide: number) => {
    A.fill(0); B.fill(0);
    const v = one(x, y, z, fine, A); lagOut.wide = one(x, y, z, wide, B); lagOut.lag = 0;
    for (let b = 0; b < 4; b++) lagOut.lag += (A[b]! - B[b]!) * Math.min(p.topPeriod / f[b * GAMER_BAND]!, wide);
    return v;
  } });
}
