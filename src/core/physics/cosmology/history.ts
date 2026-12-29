import { log, log2, two, whole } from '../../math/det';
import type { Expansion } from './expansion';
import { initialGrowth, integrateGrowth } from './growth';

// source: cubic Hermite in 1+z. At 256 intervals per octave the maximum distance error is below the camera's 0.00005 Mpc tolerance.
// source: the recipe with H0 = 100 km/s/Mpc and Ωm = 0.1 reaches 98 Gyr at a = 4096. The next octave includes 100 Gyr.
const divisions = 256, future = 13, past = 36;
const present = future * divisions, last = (future + past) * divisions;
const factor = 1 << future, limit = two(past);

function coordinate(u: number) {
  if (u >= 4294967296 / factor) {
    if (u >= limit) return last;
    const exponent = Math.floor(log2(u));
    return (future + exponent - 1 + u / two(exponent)) * divisions;
  }
  const scaled = u * factor;
  if (scaled <= 1) return 0;
  const octave = 31 - Math.clz32(scaled);
  return (octave - 1 + scaled / (1 << octave >>> 0)) * divisions;
}

function curve(scale: Float64Array) {
  const coefficients = new Float64Array(4 * (last + 1));
  const value = (i: number) => coefficients[4 * i]!;
  function set(i: number, y: number, slope: number) {
    const offset = 4 * i;
    coefficients[offset] = y;
    coefficients[offset + 1] = slope;
    if (i === last) return;
    const change = value(i + 1) - y, width = scale[i + 1]! - scale[i]!;
    const left = width * slope, right = width * coefficients[offset + 5]!;
    coefficients[offset + 2] = 3 * change - 2 * left - right;
    coefficients[offset + 3] = left + right - 2 * change;
  }
  function finish(norm: number) {
    for (let i = 0; i < last; i++) coefficients[4 * i + 1]! *= scale[i + 1]! - scale[i]!;
    for (let j = 0; j < coefficients.length; j++) coefficients[j]! /= norm;
  }
  function at(x: number) {
    const i = x | 0, t = x - i, j = 4 * i;
    return coefficients[j]! + t * (coefficients[j + 1]! + t * (coefficients[j + 2]! + t * coefficients[j + 3]!));
  }
  function slope(x: number) {
    const i = Math.min(x | 0, last - 1), t = x - i, j = 4 * i;
    const gradient = coefficients[j + 1]! + t * (2 * coefficients[j + 2]! + 3 * t * coefficients[j + 3]!);
    return gradient / (scale[i + 1]! - scale[i]!);
  }
  function inverse(y: number) {
    let lo = 0, hi = last;
    if (y >= value(lo)) return scale[lo]! - 1;
    if (y <= value(hi)) return scale[hi]! - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (value(mid) >= y) lo = mid;
      else hi = mid;
    }
    const j = 4 * lo, b = coefficients[j + 1]!, c = coefficients[j + 2]!, d = coefficients[j + 3]!;
    const change = y - value(lo);
    let t = change / (value(hi) - value(lo));
    for (let k = 0; k < 2; k++) t -= (t * (b + t * (c + t * d)) - change) / (b + t * (2 * c + 3 * t * d));
    return scale[lo]! - 1 + t * (scale[hi]! - scale[lo]!);
  }
  return { set, finish, at, slope, inverse, value };
}

export function historyOf(law: Expansion) {
  const scale = Float64Array.from({ length: last + 1 }, (_, i) => two(Math.floor(i / divisions) - future) * (1 + i % divisions / divisions));
  const age = curve(scale), eta = curve(scale), linear = curve(scale), second = curve(scale);
  const top = scale[last]!;
  let end = law.background(top), d = initialGrowth(law, top);
  // source: Hogg 1999, eqs. 15 and 30 in ln a. Radiation era tails η ∝ a, t ∝ a².
  const firstAgeGyr = law.hubbleGyr / (2 * end.expansion);
  const firstEtaMpc = law.hubbleMpc * top / end.expansion;
  let timeGyr = firstAgeGyr, lightMpc = firstEtaMpc;
  for (let i = last; i >= 0; i--) {
    const u = scale[i]!;
    if (i < last) {
      const start = end, before = scale[i + 1]!, half = Math.sqrt(before * u);
      const step = log(before / u), mid = law.background(half);
      end = law.background(u);
      const left = step / (6 * start.expansion), centre = 4 * step / (6 * mid.expansion), right = step / (6 * end.expansion);
      timeGyr += law.hubbleGyr * (left + centre + right);
      lightMpc += law.hubbleMpc * (before * left + half * centre + u * right);
      d = integrateGrowth(d, step, start, mid, end);
    }
    age.set(i, timeGyr, -law.hubbleGyr / (u * end.expansion));
    eta.set(i, lightMpc, -law.hubbleMpc / end.expansion);
    linear.set(i, d.linear, -d.velocity / u);
    second.set(i, d.second, -d.secondVelocity / u);
  }
  const norm = linear.value(present);
  age.finish(1);
  eta.finish(1);
  linear.finish(norm);
  second.finish(norm * norm);
  const etaNowMpc = eta.value(present);
  const earlyShare = (z: number) => top / (1 + z);
  const ageGyr = (z: number) => z > top - 1 ? firstAgeGyr * whole(earlyShare(z), 2) : age.at(coordinate(1 + z));
  const etaMpc = (z: number) => z > top - 1 ? firstEtaMpc * earlyShare(z) : eta.at(coordinate(1 + z));
  const fromEarlyShare = (share: number) => top / share - 1;
  const redshiftAtAgeGyr = (gyr: number) => gyr < firstAgeGyr ? fromEarlyShare(Math.sqrt(Math.max(0, gyr) / firstAgeGyr)) : age.inverse(gyr);
  const redshiftAtEtaMpc = (mpc: number) => mpc < firstEtaMpc ? fromEarlyShare(Math.max(0, mpc) / firstEtaMpc) : eta.inverse(mpc);
  const comovingMpc = (z: number) => etaNowMpc - etaMpc(z);
  const redshiftAtComovingMpc = (distanceMpc: number) => redshiftAtEtaMpc(etaNowMpc - distanceMpc);
  const growth = (z: number) => linear.at(coordinate(1 + z));
  const growth2 = (z: number) => second.at(coordinate(1 + z));
  // source: dD/d ln a = −(1+z) dD/dz for each order of Lagrangian displacement.
  const growthSlope = (z: number) => -(1 + z) * linear.slope(coordinate(1 + z));
  const growth2Slope = (z: number) => -(1 + z) * second.slope(coordinate(1 + z));
  const growthRate = (z: number) => growthSlope(z) / growth(z);
  return { etaNowMpc, ageGyr, etaMpc, comovingMpc, growth, growth2, growthRate, growthSlope, growth2Slope, redshiftAtComovingMpc,
    redshiftAtAgeGyr, redshiftAtEtaMpc, redshiftAtGrowth: linear.inverse,
    earliestRedshift: top - 1, latestRedshift: scale[0]! - 1 };
}
