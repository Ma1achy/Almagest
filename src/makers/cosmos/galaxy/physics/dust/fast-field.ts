import * as det from '../../../../../core/math/det';
import type { SceneDust } from '../gas/birthplace';
import { gamerOf } from './field';
import {
  type Drawn, gamerAges, gamerBoth, GAMER_BAND, GAMER_BANDS, GAMER_K, GAMER_OCTAVE_RMS, GAMER_OFFSETS,
  GAMER_ROTATIONS, gamerDrive, gamerLut, gamerNoise, gamerResolve, gamerSpectrum, gamerSums, LANE_SQUEEZE, LANE_WARP, laneShift, LUT_N, LUT_ZMAX
} from './gamer';

export const lagOut = { lag: 0, wide: 1 };
export function fastField(p: SceneDust) {
  const g = gamerOf(p), { f, band } = gamerSpectrum(g, p.ratio), ages = gamerAges(g, f), lut4 = gamerLut(g, p.ratio), lut = new Float64Array(lut4.length / 4);
  for (let i = 0; i < lut.length; i++) lut[i] = lut4[4 * i]!;
  const M = new Float64Array(12 * GAMER_K), scale = f.map(x => x / p.topPeriod), drive = p.drive ?? [0, 0];
  for (let k = 0; k < GAMER_K; k++) {
    for (let i = 0; i < 9; i++) M[12 * k + i] = GAMER_ROTATIONS[k]![i]! * scale[k]!;
    for (let i = 0; i < 3; i++) M[12 * k + 9 + i] = 17 * GAMER_OFFSETS[k]![i]! + 31 * p.phase[i]!;
  }
  const hand = p.hand ?? 1, c2 = p.core * p.core, turn = (r: number, k: 0 | 1) => (p.turn ? p.turn(r)[k] : k ? r * r / (r * r + c2) : 0.5 * det.log((r * r + c2) / c2)) * p.shear * (k ? 1 : hand);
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
  const lanes = (wx: number, given: number, up: number, footprint: number, ln?: Float64Array) => {
    const wy = hand * given, wz = (up - (p.flat ? 0 : p.plane(wx, given))) * p.vertical, radius = Math.sqrt(wx * wx + wy * wy), a = turn(radius, 0), strain = turn(radius, 1);
    let moved: readonly [number, number, number] = [0, 0, 0], log = 0;
    came.fill(1);
    for (let b = 0; b < GAMER_BANDS; b++) {
      const sums = gamerSums(g, b), shift = [0, 0];
      let square = 0, share = 0;
      sums.forEach((own, which) => {
        let sum = 0, unresolved = 0, driven = 0;
        for (const j of own) {
          const k = b * GAMER_BAND + j, e = strain * ages[k]!, stretch = Math.max(0.5 * (Math.abs(e) + Math.sqrt(4 + e * e)), p.vertical) * (b ? LANE_SQUEEZE : 1);
          const w = gamerResolve(footprint * stretch * scale[k]!), ak = band[k]! * gamerDrive(b, radius, drive, f[k]!);
          driven += ak * ak; unresolved += (1 - w * w) * ak * ak;
          if (w <= 0) continue;
          const ca = det.cos(a * ages[k]!), sa = det.sin(a * ages[k]!);
          sum += w * ak * noise(k, ca * wx - sa * wy + moved[0], sa * wx + ca * wy + moved[1], wz + moved[2]);
        }
        const z = sum / Math.sqrt(driven) / GAMER_OCTAVE_RMS;
        square += z * z; share += unresolved / driven / sums.length; shift[which] = z * LANE_WARP / scale[b * GAMER_BAND]!;
      });
      const su = Math.min(1, Math.sqrt(share));
      if (ln) ln[b] = 0;
      if (su >= 1) break;
      const l = read(b, Math.sqrt(square), su);
      log += l;
      if (ln) ln[b] = l;
      moved = laneShift(moved, shift[0]!, shift[1]!);
    }
    return det.exp(log);
  };
  const one = (wx: number, given: number, up: number, footprint: number, ln?: Float64Array, drawn?: Drawn) => {
    if (p.lanes) return lanes(wx, given, up, footprint, ln);
    const wy = hand * given, wz = up - (p.flat ? 0 : p.plane(wx, given)), radius = Math.sqrt(wx * wx + wy * wy), a = turn(radius, 0), strain = turn(radius, 1), ca = det.cos(a), sa = det.sin(a);
    const x = ca * wx - sa * wy, y = sa * wx + ca * wy, z = wz * p.vertical, stretch = Math.max(0.5 * (Math.abs(strain) + Math.sqrt(4 + strain * strain)), p.vertical);
    const here = drawn && drawn.inner > 0 ? drawn : undefined;
    let hx = x, hy = y, hz = z, apart = 0;
    if (here) {
      const [u, v, w] = here.at, b = turn(Math.sqrt(u * u + v * v), 0), cb = det.cos(b), sb = det.sin(b);
      hx = cb * u - sb * hand * v; hy = sb * u + cb * hand * v; hz = (w - up + wz) * p.vertical;
      apart = det.whole((x - hx), 2) + det.whole((y - hy), 2) + det.whole((z - hz), 2);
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
        if (w > 0) sum += w * ak * (part >= 1 ? noise(k, x, y, z) : part <= 0 ? noise(k, hx, hy, hz) : gamerBoth(noise(k, x, y, z), noise(k, hx, hy, hz), part, apart * det.whole(scale[k]!, 2)));
      }
      if (ln) ln[b] = 0;
      const su = Math.min(1, Math.sqrt(unresolved / driven));
      if (su >= 1) break;
      const l = read(b, Math.abs(sum) / Math.sqrt(driven) / GAMER_OCTAVE_RMS, su);
      log += l;
      if (ln) ln[b] = l;
    }
    return det.exp(log);
  };
  const A = new Float64Array(4), B = new Float64Array(4);
  return Object.assign(one, { pair: (x: number, y: number, z: number, fine: number, wide: number, drawn?: Drawn) => {
    A.fill(0); B.fill(0);
    const v = one(x, y, z, fine, A, drawn); lagOut.wide = one(x, y, z, wide, B, drawn); lagOut.lag = 0;
    for (let b = 0; b < 4; b++) lagOut.lag += (A[b]! - B[b]!) * Math.min(1 / (scale[b * GAMER_BAND]! * (1 + came[b]! * ((drawn?.stretch ?? 1) - 1))), wide);
    return v;
  } });
}
