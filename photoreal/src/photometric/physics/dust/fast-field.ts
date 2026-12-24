// The scene's dust field without allocations, four times as fast as dustField: dust-field.wgsl gamer_sum / gamer_phi as the shader reads them.
import type { SceneDust } from '../gas/birthplace';
import { EDDY_AGE_POWER } from './field';
import { GAMER_BAND, GAMER_BANDS, GAMER_DEFAULTS, GAMER_K, GAMER_LACUNARITY, GAMER_OCTAVE_RMS, GAMER_OFFSETS, GAMER_ROTATIONS, gamerDrive, gamerLut, gamerNoise, gamerSpectrum, GAMER_SQUEEZE, GAMER_WARP, LUT_N, LUT_ZMAX } from './gamer';

/** Where gas gathered into a cloud now is (`at`), the width that parts eddies that came with it from those made since, and how far it was
 *  drawn out (gather.wgsl GkMoved). NOISE-COMMIT: until the noise reads small eddies there, all of the pattern is the gas's own. */
export interface Drawn { at: readonly [number, number, number]; inner: number; stretch: number }
const resolve = (x: number) => { const t = Math.min(1, Math.max(0, (x - 0.25) / 0.25)); return 1 - t * t * (3 - 2 * t); };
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
  const age = f.map(x => Math.max(x, 1) ** EDDY_AGE_POWER);
  const c2 = p.core * p.core;
  const came = new Float64Array(GAMER_BANDS);
  let px = 0, py = 0, pz = 0;
  const one = (wx: number, wy: number, up: number, footprint: number, ln?: Float64Array, warp = footprint, drawn?: Drawn) => {
    const wz = up - p.plane(wx, wy), r2 = wx * wx + wy * wy, radius = Math.sqrt(r2), own = shear?.(radius);
    const theta = (own ? own[0] : 0.5 * Math.log((r2 + c2) / c2)) * p.shear, g = (own ? own[1] : r2 / (r2 + c2)) * p.shear;
    const z = wz * p.vertical, fp0 = footprint / p.topPeriod, wp0 = warp / p.topPeriod;
    const here = undefined as Drawn | undefined, hx = here ? here.at[0] : wx, hy = here ? here.at[1] : wy, hz = here ? (here.at[2] - up + wz) * p.vertical : z;
    const hr = here ? Math.hypot(hx, hy) : radius, thetaHere = here ? (shear ? shear(hr)[0] : 0.5 * Math.log((hr * hr + c2) / c2)) * p.shear : theta, inner = here ? here.inner / p.topPeriod : 0;
    came.fill(1);
    void drawn;
    let log = 0, mx = 0, my = 0, mz = 0;
    for (let b = 0; b < GAMER_BANDS; b++) {
      let s0 = 0, s1 = 0, u0 = 0, u1 = 0, d0 = 0, d1 = 0, m0 = 0, m1 = 0;
      const squeeze = b ? GAMER_SQUEEZE : 1;
      for (let k = b * GAMER_BAND; k < (b + 1) * GAMER_BAND; k++) {
        const gk = g * age[k]!, span = Math.max(0.5 * (Math.abs(gk) + Math.sqrt(4 + gk * gk)), p.vertical) * f[k]!, part = here ? resolve(inner * span) : 1, wide = squeeze * span * (here ? 1 + part * (here.stretch - 1) : 1), second = false; // one sum a band (dust-field.wgsl gamer_own)
        const w = resolve(fp0 * wide), m = warp === footprint ? w : resolve(wp0 * wide), a = band[k]! * gamerDrive(b, radius, p.drive ?? [0, 0], f[k]!), o = 12 * k, u = (1 - w * w) * a * a;
        if (second) { d1 += a * a; u1 += u; } else { d0 += a * a; u0 += u; }
        if (k % GAMER_BAND === 0) came[b] = part;
        if (w <= 0 && m <= 0) continue;
        const at = (theta: number, wx: number, wy: number, z: number) => { const cs = Math.cos(theta * age[k]!), sn = Math.sin(theta * age[k]!), x = cs * wx - sn * wy + mx, y = sn * wx + cs * wy + my, q = z + mz;
        px = x; py = y; pz = q; return gamerNoise(M[o]! * x + M[o + 1]! * y + M[o + 2]! * q + M[o + 9]!, M[o + 3]! * x + M[o + 4]! * y + M[o + 5]! * q + M[o + 10]!, M[o + 6]! * x + M[o + 7]! * y + M[o + 8]! * q + M[o + 11]!); };
        let n = part > 0 ? at(theta, wx, wy, z) : 0;
        if (part < 1) { const x = px, y = py, q = pz, m = at(thetaHere, hx, hy, hz), s = f[k]! / p.topPeriod; n = m; void [x, y, q, s]; }
        n *= a;
        if (second) { s1 += w * n; m1 += m * n; } else { s0 += w * n; m0 += m * n; }
      }
      const sum = Math.sqrt(s0 * s0 / d0) / GAMER_OCTAVE_RMS, su = Math.min(1, Math.sqrt(u0 / d0));
      const step = GAMER_WARP / GAMER_OCTAVE_RMS / f[b * GAMER_BAND]! * p.topPeriod, q0 = m0 / Math.sqrt(d0) * step, q1 = 0;
      mx += 0.36 * q0 + 0.8 * q1; my += 0.48 * q0 - 0.6 * q1; mz += 0.8 * q0;
      if (ln) ln[b] = 0;
      if (su >= 1) break;
      const u = Math.min(LUT_N - 1, Math.max(0, Math.sqrt(Math.min(sum, LUT_ZMAX) / LUT_ZMAX) * LUT_N - 0.5)), v = su * (LUT_N - 1);
      const i = Math.min(LUT_N - 2, Math.floor(u)), j = Math.min(LUT_N - 2, Math.floor(v)), fu = u - i, fv = v - j, o = LUT_N * (j + LUT_N * b) + i;
      const was = log;
      log += (1 - fv) * (lut[o]! + fu * (lut[o + 1]! - lut[o]!)) + fv * (lut[o + LUT_N]! + fu * (lut[o + LUT_N + 1]! - lut[o + LUT_N]!));
      if (ln) ln[b] = log - was;
    }
    return Math.exp(log);
  };
  const A = new Float64Array(4), B = new Float64Array(4);
  return Object.assign(one, { pair: (x: number, y: number, z: number, fine: number, wide: number, drawn?: Drawn) => {
    A.fill(0); B.fill(0);
    const v = one(x, y, z, fine, A, fine, drawn); lagOut.wide = one(x, y, z, wide, B, fine, drawn); lagOut.lag = 0;
    for (let b = 0; b < 4; b++) lagOut.lag += (A[b]! - B[b]!) * Math.min(p.topPeriod / (f[b * GAMER_BAND]! * (1 + came[b]! * ((drawn?.stretch ?? 1) - 1))), wide);
    return v;
  } });
}
