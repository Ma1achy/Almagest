import * as det from '../../../../../../core/math/det';
import { atomicColumn, molecularColumn, type GasProfiles } from '../profiles';
import type { Phase, GasFieldTables } from '../field';
import { bins, turn } from './azimuth';

export const ringIndex = (t: GasFieldTables, r: number) =>
  Math.min(bins - 1, Math.floor(bins * det.pow((r / t.maxR), (2 / 3))));

function weight(a: Float64Array, u: number) {
  const i = Math.floor(u);
  return a[i % bins]! * (1 - u + i) + a[(i + 1) % bins]! * (u - i);
}

export function blendRings(a: Float64Array, b: Float64Array, f: number, u: number) {
  return (1 - f) * weight(a, u) + f * weight(b, u);
}

export function radialPair(t: GasFieldTables, r: number) {
  const x = r / t.maxR;
  let j = Math.max(0, Math.min(bins - 2, Math.floor(bins * det.cbrt(x*x) - .5)));
  while (j > 0 && r < t.rings[j]!.r) j--;
  while (j < bins - 2 && r >= t.rings[j+1]!.r) j++;
  const a = t.rings[j]!, b = t.rings[j + 1]!;
  const f = Math.max(0, Math.min(1, (r - a.r) / (b.r - a.r)));
  return { a, b, f, dg: a.dg + f * (b.dg - a.dg) };
}

export function modulation(row: ReturnType<typeof radialPair>, key: 'W' | 'HI' | 'H2' | 'carrying' | 'cold', phi: number) {
  return blendRings(row.a[key], row.b[key], row.f, (phi / turn % 1 + 2) * bins - .5);
}

export function azimuth(row: ReturnType<typeof radialPair>, atomic: boolean, q: number) {
  const key = atomic ? 'atomicCDF' : 'molecularCDF';
  const x = row.a[key], y = row.b[key];
  const at = (i: number) => x.values[i]! + row.f * (y.values[i]! - x.values[i]!);
  const shift = x.shift + row.f * (y.shift - x.shift);
  const target = ((q + 1) * bins + shift) % bins;
  let lo = 0, hi = bins - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) < target) lo = mid + 1;
    else hi = mid;
  }
  const start = lo ? at(lo - 1) : 0;
  return row.a.hand * turn * (lo + (target - start) / (at(lo) - start || 1)) / bins;
}

export function column(t: GasFieldTables, phase: Phase, r: number, phi: number, a = radialPair(t, r)) {
  const g = t.profiles;
  if (phase === 'HI') return modulation(a, 'HI', phi) * atomicColumn(g, r);
  return molecularPhase(t, phase, a, molecularShare(g, r, phi, a));
}

function molecularShare(g: GasProfiles, r: number, phi: number, a: ReturnType<typeof radialPair>) {
  return modulation(a, 'H2', phi) * molecularColumn(g, r) / g.masses.mH2;
}

export function molecularPhase(t: GasFieldTables, phase: 'H2' | 'ep', a: ReturnType<typeof radialPair>, molecular: number) {
  const lift = (1 - a.f) * a.a.lift + a.f * a.b.lift;
  return molecular * (phase === 'H2' ? t.mH2 : a.dg ? lift * t.ep * t.dustMass / a.dg : 0);
}
