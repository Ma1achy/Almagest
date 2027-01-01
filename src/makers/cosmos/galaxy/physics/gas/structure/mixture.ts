import * as det from '../../../../../../core/math/det';
import { fft } from '../../../../../../core/math/fourier/fft';
import { params as p } from '../../data/params';
import type { GalaxyPotential } from '../../potential';
import { MYR_PER_KPC_PER_KMS } from '../../../../../../core/physics/dynamics/units';
import { MILKY_WAY } from '../../../catalogue/milky-way';
import { gaussian } from '../flow/profile.twin';
import { leroyPressure } from '../pressure';
import { type GasProfiles } from '../profiles';
import { smoothstep01 } from '../../../subsystems/disc-pattern';
import { bins, turn, normalise } from './azimuth';
import { spiralRing } from './spiral';

export function circularConvolve(a: Float64Array, kernel: Float64Array) {
  const n = a.length, ar = Float64Array.from(a), ai = new Float64Array(n), kr = Float64Array.from(kernel), ki = new Float64Array(n);
  fft(ar, ai, false);
  fft(kr, ki, false);
  for (let i = 0; i < n; i++) {
    const r = ar[i]! * kr[i]! - ai[i]! * ki[i]!;
    ai[i] = ar[i]! * ki[i]! + ai[i]! * kr[i]!;
    ar[i] = r;
  }
  fft(ar, ai, true);
  for (let i = 0; i < n; i++) a[i] = ar[i]! / n;
}

// Cold neutral medium share of the atomic gas. Two-phase equilibrium
// gives more CNM at higher pressure (Wolfire+2003): 40% at the solar
// circle (Heiles & Troland 2003).
// Dickey et al. 2009 (arXiv:0901.2379) find 15–20% cold HI from
// the solar circle to 25 kpc. Retain pressure contrasts across arms,
// blending from the local calibration over one radial kpc.
export function coldNormalisation(g: GasProfiles, r: number, meanPressure: number, capture: number) {
  if (!g.ring || r <= MILKY_WAY.r0Kpc || !(meanPressure > 0)) return p.cnmSolar;
  const ambient = (.175 - capture) / (1 - capture);
  const outer = ambient * det.pow((p.cnmPressure / meanPressure), p.cnmIndex);
  return p.cnmSolar + (outer - p.cnmSolar) * smoothstep01(0, 1, r - MILKY_WAY.r0Kpc);
}

export const coldFraction = (pressure: number, normalisation = p.cnmSolar) =>
  Math.min(p.cnmMax, normalisation * det.pow((Math.max(0, pressure) / p.cnmPressure), p.cnmIndex));
export const carrier = (cold: number) => cold + p.warmDust * (1 - cold);

export function distributeGas(
  m: GalaxyPotential, g: GasProfiles, r: number, params: ReturnType<typeof spiralRing>, frontShare: number,
  W: Float64Array, HI: Float64Array, H2: Float64Array, lanes: Float64Array, fragments: Float64Array,
) {
  const { capture, sin, activity, barGate } = params;
  const n = W.length;
  normalise(W);
  const hi = g.sigmaHI(r), h2 = g.sigmaH2(r), stars = m.stars.surfaceDensity(r) / 1e6;
  const meanP = leroyPressure(hi + h2, stars, g.rd);
  const cold = new Float64Array(n);
  const cnm = coldNormalisation(g, r, meanP, capture);
  for (let i = 0; i < n; i++) {
    const w = W[i]!;
    const pressure = leroyPressure((hi + h2) * w, stars, g.rd);
    cold[i] = coldFraction(pressure, cnm);
    const q = det.pow((pressure / meanP), p.pressureIndex);
    const total = hi + h2 * q;
    H2[i] = total ? w * h2 * q / total : w;
    HI[i] = total ? w * hi / total : w;
  }
  const sigma = p.cEff * p.lifetime / MYR_PER_KPC_PER_KMS * n / (turn * r * sin);
  const reach = Math.min(n / 2, Math.ceil(4 * sigma));
  if (n > bins) {
    const kernel = new Float64Array(n);
    kernel[0] = 1;
    for (let j = 1; j <= reach; ++j) {
      const w = gaussian(j / sigma) * (j === n / 2 ? .5 : 1);
      kernel[j]! += w;
      kernel[(n - j) % n]! += w;
    }
    circularConvolve(H2, kernel);
    circularConvolve(HI, kernel);
  } else {
    const raw = H2.slice(), rawHI = HI.slice();
    for (let j = 1; j <= reach; ++j) {
      const w = gaussian(j / sigma) * (j === n / 2 ? .5 : 1);
      for (let i = 0; i < n; ++i) {
        H2[i]! += w * (raw[(i + j) % n]! + raw[(i + n - j) % n]!);
        HI[i]! += w * (rawHI[(i + j) % n]! + rawHI[(i + n - j) % n]!);
      }
    }
  }
  normalise(H2);
  normalise(HI);
  normalise(fragments);
  // source: ESTIMATE, 95 pc sigma front
  const mixed = .6 * activity * barGate;
  const front = frontShare * mixed * Math.min(1, 1.4 * Math.max(...lanes)) * smoothstep01(.25, 1, r / g.rd);
  normalise(lanes);
  for (let i = 0; i < n; i++) {
    H2[i] = (1 - mixed) * H2[i]! + (mixed - front) * fragments[i]! + front * lanes[i]!;
    // The shock compresses the cold atomic phase with the molecular gas;
    // the warm phase, transonic at 7 km/s, barely responds (two-phase
    // spiral shocks: Dobbs & Bonnell 2007 MNRAS 376 1747). The cold share
    // itself rises with the shock pressure (coldFraction).
    HI[i] = fragments[i]! * (cold[i]! * HI[i]! + 1 - cold[i]!);
  }
  normalise(HI);
  return { hi, h2, cold };
}

export function compressGas(
  HI: Float64Array, H2: Float64Array, cold: Float64Array, bar: { front: number; lanes: Float64Array },
  capture: number, sheet: Float64Array,
) {
  const n = HI.length;
  if (bar.front > 0) {
    for (let i = 0; i < n; i++) {
      H2[i] = (1 - bar.front) * H2[i]! + bar.front * bar.lanes[i]!;
      HI[i] = (1 - bar.front * cold[i]!) * HI[i]! + bar.front * cold[i]! * bar.lanes[i]!;
    }
    normalise(HI);
  }
  if (capture) {
    for (let i = 0; i < n; i++) {
      const ambient = HI[i]! * (1 - capture), shocked = capture * sheet[i]!;
      HI[i] = ambient + shocked;
      cold[i] = (ambient * cold[i]! + shocked) / HI[i]!;
    }
  }
}
