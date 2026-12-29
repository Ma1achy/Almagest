// The scene's dust field without allocations, four times as fast as dustField: dust-field.wgsl gamer_band / gamer_ln_phi as the shader reads them.
import type { SceneDust } from '../gas/birthplace';
import { dustRise, gamerOf } from './field';
import { type Drawn, gamerBoth, GAMER_BAND, GAMER_BANDS, GAMER_K, GAMER_OCTAVE_RMS, GAMER_OFFSETS, GAMER_ROTATIONS, gamerDrive, gamerLut, gamerNoise, gamerResolve, gamerSpectrum, LANE_SPREAD, LUT_N, LUT_ZMAX } from './gamer';

const LANE_LOST = LANE_SPREAD.flat().reduce((a, b) => a + b, 0);
/** Per-band lag of the last pair() call. */
export const lagOut = { lag: 0, wide: 1, /** Spread of the threads that the last read of the lanes did not see (gamer.ts LANE_SPREAD). */ lost: 0 };
/** Points are the galaxy's own; the pattern hangs on the warped midplane. */
export function fastField(p: SceneDust) {
  const g = gamerOf(p), { f, band } = gamerSpectrum(g, p.ratio), lut4 = gamerLut(g, p.ratio), lut = new Float64Array(lut4.length / 4);
  for (let i = 0; i < lut.length; i++) lut[i] = lut4[4 * i]!;
  const M = new Float64Array(12 * GAMER_K), scale = f.map(x => x / p.topPeriod), drive = p.drive ?? [0, 0], ages = f.map(x => Math.max(x, 1) ** (-2 / 3));
  for (let k = 0; k < GAMER_K; k++) {
    for (let i = 0; i < 9; i++) M[12 * k + i] = GAMER_ROTATIONS[k]![i]! * scale[k]!;
    for (let i = 0; i < 3; i++) M[12 * k + 9 + i] = 17 * GAMER_OFFSETS[k]![i]! + 31 * p.phase[i]!;
  }
  const c2 = p.core * p.core, turn = (r: number, k: 0 | 1) => (p.turn ? p.turn(r)[k] : k ? r * r / (r * r + c2) : 0.5 * Math.log((r * r + c2) / c2)) * p.shear;
  const noise = (k: number, x: number, y: number, z: number) => {
    const o = 12 * k;
    return gamerNoise(M[o]! * x + M[o + 1]! * y + M[o + 2]! * z + M[o + 9]!, M[o + 3]! * x + M[o + 4]! * y + M[o + 5]! * z + M[o + 10]!, M[o + 6]! * x + M[o + 7]! * y + M[o + 8]! * z + M[o + 11]!);
  };
  const came = new Float64Array(GAMER_BANDS);
  const read = (b: number, zr: number, su: number) => {
    const u = Math.min(LUT_N - 1, Math.max(0, Math.sqrt(Math.min(zr, LUT_ZMAX) / LUT_ZMAX) * LUT_N - 0.5)), v = su * (LUT_N - 1);
    const i = Math.min(LUT_N - 2, Math.floor(u)), j = Math.min(LUT_N - 2, Math.floor(v)), fu = u - i, fv = v - j, o = LUT_N * (j + LUT_N * b) + i;
    return (1 - fv) * (lut[o]! + fu * (lut[o + 1]! - lut[o]!)) + fv * (lut[o + LUT_N]! + fu * (lut[o + LUT_N + 1]! - lut[o + LUT_N]!));
  };
  // The noise of cloud/galaxy-real (gamer.ts laneSum).
  const lanes = (wx: number, wy: number, up: number, footprint: number, ln?: Float64Array) => {
    const wz = dustRise(up - (p.flat ? 0 : p.plane(wx, wy)), p.rise ?? 0) * p.vertical, radius = Math.sqrt(wx * wx + wy * wy), a = turn(radius, 0), strain = turn(radius, 1);
    let mx = 0, my = 0, mz = 0, log = 0;
    came.fill(1);
    lagOut.lost = LANE_LOST;
    for (let b = 0; b < GAMER_BANDS; b++) {
      let s0 = 0, s1 = 0, d0 = 0, d1 = 0, l0 = 0, l1 = 0;
      for (let j = 0; j < GAMER_BAND; j++) {
        const k = b * GAMER_BAND + j, e = strain * ages[k]!, span = Math.max(0.5 * (Math.abs(e) + Math.sqrt(4 + e * e)), p.vertical) * (b ? 1.2 : 1) * scale[k]!, w = gamerResolve(footprint * span);
        const ak = band[k]! * gamerDrive(b, radius, drive, f[k]!), second = b >= g.sheets! && (j === 1 || j === 2);
        if (second) { d1 += ak * ak; l1 += (1 - w * w) * ak * ak; } else { d0 += ak * ak; l0 += (1 - w * w) * ak * ak; }
        lagOut.lost -= LANE_SPREAD[b]![j]! * Math.min(1, w * w);
        if (w <= 0) continue;
        const ca = Math.cos(a * ages[k]!), sa = Math.sin(a * ages[k]!), n = w * ak * noise(k, ca * wx - sa * wy + mx, sa * wx + ca * wy + my, wz + mz);
        if (second) s1 += n; else s0 += n;
      }
      const z0 = s0 / Math.sqrt(d0) / GAMER_OCTAVE_RMS, z1 = d1 ? s1 / Math.sqrt(d1) / GAMER_OCTAVE_RMS : 0, su = Math.min(1, Math.sqrt(d1 ? .5 * (l0 / d0 + l1 / d1) : l0 / d0));
      if (ln) ln[b] = 0;
      if (su >= 1) break;
      const l = read(b, Math.hypot(z0, z1), su), shift = .03 / scale[b * GAMER_BAND]!;
      log += l;
      if (ln) ln[b] = l;
      mx += (.36 * z0 + .8 * z1) * shift; my += (.48 * z0 - .6 * z1) * shift; mz += .8 * z0 * shift;
    }
    return Math.exp(log);
  };
  const one = (wx: number, wy: number, up: number, footprint: number, ln?: Float64Array, drawn?: Drawn) => {
    if (p.lanes) return lanes(wx, wy, up, footprint, ln);
    const mid = p.flat ? 0 : p.plane(wx, wy), wz = dustRise(up - mid, p.rise ?? 0), radius = Math.sqrt(wx * wx + wy * wy), a = turn(radius, 0), g = turn(radius, 1), ca = Math.cos(a), sa = Math.sin(a);
    const x = ca * wx - sa * wy, y = sa * wx + ca * wy, z = wz * p.vertical, stretch = Math.max(0.5 * (Math.abs(g) + Math.sqrt(4 + g * g)), p.vertical);
    const here = drawn && drawn.inner > 0 ? drawn : undefined;
    let hx = x, hy = y, hz = z, apart = 0;
    if (here) {
      const [u, v, w] = here.at, b = turn(Math.sqrt(u * u + v * v), 0), cb = Math.cos(b), sb = Math.sin(b);
      hx = cb * u - sb * v; hy = sb * u + cb * v; hz = (p.rise ? dustRise(w - mid, p.rise) : w - up + wz) * p.vertical;
      apart = (x - hx) ** 2 + (y - hy) ** 2 + (z - hz) ** 2;
    }
    came.fill(1);
    let log = 0;
    for (let b = 0; b < GAMER_BANDS; b++) {
      let sum = 0, unresolved = 0, driven = 0;
      for (let k = b * GAMER_BAND; k < (b + 1) * GAMER_BAND; k++) {
        const span = stretch * scale[k]!, part = here ? gamerResolve(here.inner * span) : 1;
        const w = gamerResolve(footprint * span * (here ? 1 + part * (here.stretch - 1) : 1)), ak = band[k]! * gamerDrive(b, radius, drive, f[k]!);
        driven += ak * ak; unresolved += (1 - w * w) * ak * ak;
        if (k === b * GAMER_BAND) came[b] = part;
        if (w > 0) sum += w * ak * (part >= 1 ? noise(k, x, y, z) : part <= 0 ? noise(k, hx, hy, hz) : gamerBoth(noise(k, x, y, z), noise(k, hx, hy, hz), part, apart * scale[k]! ** 2));
      }
      if (ln) ln[b] = 0;
      const su = Math.min(1, Math.sqrt(unresolved / driven));
      if (su >= 1) break;
      const u = Math.min(LUT_N - 1, Math.max(0, Math.sqrt(Math.min(Math.abs(sum) / Math.sqrt(driven) / GAMER_OCTAVE_RMS, LUT_ZMAX) / LUT_ZMAX) * LUT_N - 0.5)), v = su * (LUT_N - 1);
      const i = Math.min(LUT_N - 2, Math.floor(u)), j = Math.min(LUT_N - 2, Math.floor(v)), fu = u - i, fv = v - j, o = LUT_N * (j + LUT_N * b) + i;
      const l = (1 - fv) * (lut[o]! + fu * (lut[o + 1]! - lut[o]!)) + fv * (lut[o + LUT_N]! + fu * (lut[o + LUT_N + 1]! - lut[o + LUT_N]!));
      log += l;
      if (ln) ln[b] = l;
    }
    return Math.exp(log);
  };
  const A = new Float64Array(4), B = new Float64Array(4);
  return Object.assign(one, { pair: (x: number, y: number, z: number, fine: number, wide: number, drawn?: Drawn) => {
    A.fill(0); B.fill(0);
    const v = one(x, y, z, fine, A, drawn); lagOut.wide = one(x, y, z, wide, B, drawn); lagOut.lag = 0;
    for (let b = 0; b < 4; b++) lagOut.lag += (A[b]! - B[b]!) * Math.min(1 / (scale[b * GAMER_BAND]! * (1 + came[b]! * ((drawn?.stretch ?? 1) - 1))), wide);
    return v;
  } });
}
