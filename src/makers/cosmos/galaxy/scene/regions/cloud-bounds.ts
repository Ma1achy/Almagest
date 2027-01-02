import * as det from '../../../../../core/math/det';
import type { Vector3 } from '../../../../../core/math/vec';
import type { SceneDust } from '../../physics/gas/birthplace';
import { GAMER_BAND, GAMER_BANDS, LUT_N, gamerLut, gamerResolve, type GamerParams } from '../../physics/dust/gamer';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { verticalAt } from '../../physics/gas/flow/vertical';
import { atomicColumn, molecularColumn } from '../../physics/gas/profiles';
import { MSUN_PC3_PER_H } from '../../physics/nebular/regions/front';

const fastRowMaxCache = new Map<string, Float64Array>();
export function fastRowMax(g: GamerParams, ratio: number): Float64Array {
  const key = `${ratio}|${g.sheets ?? ''}`;
  let cached = fastRowMaxCache.get(key);
  if (cached) return cached;
  const lut4 = gamerLut(g, ratio);
  cached = new Float64Array(GAMER_BANDS * LUT_N);
  for (let b = 0; b < GAMER_BANDS; b++) {
    let suffix = 0;
    for (let j = LUT_N - 1; j >= 0; j--) {
      for (let i = 0; i < LUT_N; i++) {
        const v = lut4[4 * (LUT_N * (j + LUT_N * b) + i)]!;
        if (v > suffix) suffix = v;
      }
      cached[b * LUT_N + j] = suffix;
    }
  }
  fastRowMaxCache.set(key, cached);
  return cached;
}

export function cloudFastBound(p: SceneDust, scale: readonly number[], rowMax: Float64Array, footprint: number, minStretchFactor: number): number {
  const factor = footprint * Math.max(1, p.vertical) * minStretchFactor;
  let log = 0;
  for (let b = 0; b < GAMER_BANDS; b++) {
    const w0 = gamerResolve(factor * scale[b * GAMER_BAND]!);
    if (w0 <= 0) break;
    const suMin = Math.sqrt(Math.max(0, 1 - w0 * w0));
    const j = Math.min(LUT_N - 1, Math.floor(suMin * (LUT_N - 1)));
    log += rowMax[b * LUT_N + j]!;
  }
  return det.exp(log) * 1.001;
}

export function ringBounds(gas: AnalyticDiscGas) {
  const rings = gas.tables.rings;
  const maxHI = new Float64Array(rings.length);
  const maxH2 = new Float64Array(rings.length);
  for (let i = 0; i < rings.length; i++) {
    let hi = 0, h2 = 0;
    const r = rings[i]!;
    for (let k = 0; k < r.HI.length; k++) {
      if (r.HI[k]! > hi) hi = r.HI[k]!;
      if (r.H2[k]! > h2) h2 = r.H2[k]!;
    }
    maxHI[i] = hi;
    maxH2[i] = h2;
  }
  return { maxHI, maxH2 };
}

export function cloudMeanBound(
  gas: AnalyticDiscGas,
  bounds: ReturnType<typeof ringBounds>,
  site: Vector3,
  padPc: number,
): number {
  const t = gas.tables, g = t.profiles, rSite = det.hypot(site[0], site[1]) * gas.kpcPerUnit;
  const padKpc = padPc / 1000;
  const rLo = Math.max(0, rSite - padKpc), rHi = Math.min(t.maxR, rSite + padKpc);
  let modHI = 0, modH2 = 0;
  const rings = t.rings;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i]!;
    if (r.hi < rLo && i + 1 < rings.length && rings[i + 1]!.r < rLo) continue;
    if (r.lo > rHi && i > 0 && rings[i - 1]!.r > rHi) break;
    if (bounds.maxHI[i]! > modHI) modHI = bounds.maxHI[i]!;
    if (bounds.maxH2[i]! > modH2) modH2 = bounds.maxH2[i]!;
  }
  const h2Scale = t.mH2 / Math.max(g.masses.mH2, 1e-30);
  const invRoot2Pi = 1 / Math.sqrt(2 * Math.PI);
  let best = 0;
  const steps = 12;
  for (let k = 0; k <= steps; k++) {
    const r = rLo + ((rHi - rLo) * k) / steps;
    const v = verticalAt(t.vertical, r);
    const h2 = (molecularColumn(g, r) * h2Scale * modH2 * invRoot2Pi) / Math.max(v.H2.rms, 1e-6);
    const hi = (atomicColumn(g, r) * modHI * invRoot2Pi) / Math.max(v.HI.rms, 1e-6);
    const total = (h2 + hi) / MSUN_PC3_PER_H;
    if (total > best) best = total;
  }
  return best * 1.1;
}
