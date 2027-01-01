import { once } from '../../../../../core/memory/once';
import * as det from '../../../../../core/math/det';
import { hash } from './tree';
import sed from '../../../../../generated/default_sed_v2.json';
import { stellarML } from '../../physics/galaxy-model';
import { stellarColours } from '../../spectrum/emission/stellar-spectra';
import { REGISTERED_BANDS } from '../../spectrum/bands.gen';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, LUT_AGE } from '../../spectrum/band-table';

export function maxPhysicalStarLum1e6LsunR(logAge: number): number {
  if (logAge >= 9.35) return 0.014;
  if (logAge >= 8.4) {
    const t = (9.35 - logAge) / 0.95;
    return 0.014 + 0.046 * t * t;
  }
  const t = Math.min(Math.max((8.4 - logAge) / 2.0, 0.0), 1.0);
  return 0.06 + 0.42 * t * t;
}

export function mainSequenceWeight(rank: number): number {
  const t = Math.min(1, Math.max(0, 3 * rank));
  return det.whole((0.03 + 0.97 * t), 4);
}

export function sampleStarPowerLawLf(uLf: number, logAge: number): number {
  return maxPhysicalStarLum1e6LsunR(logAge) * relativeStarLuminosity(uLf);
}

export function relativeStarLuminosity(uLf: number): number {
  const u = Math.min(Math.max(uLf, 0.0), 1.0);
  const beacon = u > 0.962 ? 8.5 * det.pow((u - 0.962) / 0.038, 2.25) : 0.0;
  const giant = 1.65 * det.pow(u, 5.2);
  const subgiant = 0.52 * det.pow(u, 1.95);
  return (0.035 + subgiant + giant + beacon) * mainSequenceWeight(u);
}

// Tonry & Schneider (1988), AJ 96, 807. The starfield sampler returns
// relative weights. Normalise its brightest quantile to the physical ceiling,
// then assign the brightest share of the light to the explicit star catalogue.
const luminosities = once(() => {
  const bins = 4096;
  const peak = sampleStarPowerLawLf(1, 10);
  const weights = Float64Array.from({ length: bins }, (_, i) => sampleStarPowerLawLf((i + 0.5) / bins, 10) / peak);
  return { weights, total: weights.reduce((sum, l) => sum + l, 0) };
});
let lastMoment = { resolvedLight: NaN, value: 0 };
export function unresolvedMoment(resolvedLight: number): number {
  if (lastMoment.resolvedLight !== resolvedLight) lastMoment = { resolvedLight, value: tailMoment(resolvedLight) };
  return lastMoment.value;
}
function tailMoment(resolvedLight: number): number {
  const { weights, total } = luminosities();
  let remaining = total * (1 - resolvedLight);
  let first = 0,
    second = 0;
  for (const l of weights) {
    const light = Math.min(remaining, l);
    first += light;
    second += light * l;
    remaining -= light;
    if (remaining <= 0) break;
  }
  return first > 0 ? second / first : 0;
}

// Carlsten et al. (2019), eq. 5. SDSS g,i proxy for MegaCam.
export function fluctuationLuminosity(g: number, i: number) {
  const colour = Math.min(0.8, Math.max(0.3, -2.5 * det.log10(g / i)));
  const magnitude = -3.48 + 2.48 * colour;
  return det.pow10((0.4 * (4.65 - magnitude))) / (1e6 * i);
}

// Willmer (2018), Vega absolute magnitude, Cousins R.
export const SOLAR_R = 4.43;
const colour = stellarColours(REGISTERED_BANDS);
const fullMoment = once(() => tailMoment(0));
export function fluctuationGrid(logAge: number, iz: number, ia: number) {
  const t = Math.max(0, Math.min(1, (logAge - 8.1) / 1.1));
  // Blakeslee, Vazdekis & Ajhar (2001), Table 2, Cousins R as
  // a proxy for r. Interpolate the old solar sequence between 7.9
  // and 12.6 Gyr at fixed metallicity. Leave 10 Gyr out.
  const z = sed.grids.log10_z_solar[iz]!;
  const { i, t: f } = bracket([-1.7, -1.3, -0.7, -0.4, 0, 0.2], z);
  const at = (m: number[]) => m[i]! * (1 - f) + m[i + 1]! * f;
  const lower = at([-2.39, -2.08, -1.13, -0.51, 0.33, 0.68]);
  const upper = at([-1.9, -1.71, -0.95, -0.32, 0.5, 0.85]);
  const mR = lower + ((upper - lower) * (logAge - det.log10(7.9e9))) / det.log10(12.6 / 7.9);
  const old = Math.min(1, Math.max(0, (logAge - 9.4) / 0.45));
  return (
    old * det.pow10((0.4 * (SOLAR_R - mR) - 6)) +
    (1 - old) *
      ((1 - t) * fullMoment() * maxPhysicalStarLum1e6LsunR(logAge) +
        t * fluctuationLuminosity(colour.g[iz]![ia]!, colour.i[iz]![ia]!))
  );
}

export function stellarGpuTable(lut: Float32Array, resolvedLight: number) {
  const gpu = lut.slice();
  const fraction = unresolvedMoment(resolvedLight) / fullMoment();
  for (let z = 0; z < colour.g.length; z++) {
    for (let i = 0; i < BAND_LUT_N_AGE; i++) {
      gpu[4 * (BAND_LUT_HEADER_VEC4S + z * BAND_LUT_N_AGE + i) + 3] =
        fraction * fluctuationGrid(lut[LUT_AGE + i]!, z, i);
    }
  }
  return gpu;
}

const share = [0.009, 0.055, 0.16, 0.216, 0.31, 0.25];
export function fieldLF(reserved: number) {
  const power = [30, 6, 1.25, 0.27, 0.025, 0];
  const scale =
    unresolvedMoment(reserved) /
    fullMoment() /
    power.reduce((sum, l, i) => sum + l * share[i]! * samplesOf().secondMoment[i]!, 0);
  return share.map((light, i) => ({ share: light, power: power[i]! * scale }));
}

const GROUP = 128;
function phaseSamples(phase: number, count: number) {
  const samples = [];
  let total = 0,
    hotLight = 0;
  for (let j = 0; j < count; j++) {
    const u = (j + 0.5) / count;
    // source: Kroupa IMF
    const mass = (1 - u) * det.pow(0.08, -0.3) + u * det.pow(0.5, -0.3);
    const range = [4, 6, 1.55, 5, 16][phase];
    const weight =
      range === undefined
        ? det.pow(mass, (-2.5 / 0.3))
        : phase === 4
          ? det.pow((1 - u * (1 - det.pow(range, -0.325))), (-1 / 0.325))
          : det.pow((1 - u * (1 - det.pow(range, -0.75))), (-1 / 0.75));
    const hot = phase < 3 ? 1 / (1 + det.exp(16 * (u - 0.51))) : det.whole(u, 4);
    total += weight;
    hotLight += hot * weight;
    samples.push({ weight, hot });
  }
  for (const star of samples) {
    star.weight *= count / total;
    star.hot = (star.hot - hotLight / total) / Math.max(hotLight / total, 1 - hotLight / total);
  }
  return samples;
}
const samplesOf = once(() => {
  const phases = share.map((_, phase) => Array.from({ length: GROUP + 1 }, (_, n) => phaseSamples(phase, n)));
  const peakWeight = phases.map((tables) => Math.max(...tables.slice(1).map((row) => row.at(-1)!.weight)));
  const squares = phases.map((tables) =>
    tables.map((row) => row.reduce((sum, star) => sum + det.whole(star.weight, 2), 0)),
  );
  return { phases, peakWeight, squares, secondMoment: squares.map((row) => row[GROUP]! / GROUP) };
});

export function stellarSample(phase: number, n: number, index: number, seed: number) {
  const group = Math.floor(index / GROUP);
  const scramble = hash(seed ^ group);
  const start = group * GROUP;
  const size = Math.min(GROUP, n - start);
  const rank = ((index - start) * (size === GROUP ? 53 : 1) + scramble) % size;
  return samplesOf().phases[phase]![size]![rank]!;
}

const ages = sed.grids.log10_age_yr,
  metals = sed.grids.log10_z_solar;
const momentsOf = once(() => metals.map((_, z) => ages.map((age, i) => fluctuationGrid(age, z, i))));
function bracket(xs: number[], x: number) {
  let i = xs.length - 2;
  while (i > 0 && xs[i]! > x) i--;
  return { i, t: Math.min(1, Math.max(0, (x - xs[i]!) / (xs[i + 1]! - xs[i]!))) };
}
export function stellarBins(lum: number, age: number, z: number, lf: ReturnType<typeof fieldLF>) {
  const a = bracket(ages, age),
    b = bracket(metals, z);
  const moments = momentsOf(), { peakWeight, squares, secondMoment } = samplesOf();
  const at = (j: number) => moments[j]![a.i]! * (1 - a.t) + moments[j]![a.i + 1]! * a.t;
  const bar = at(b.i) * (1 - b.t) + at(b.i + 1) * b.t;
  let remaining = Math.max(lf.length, Math.round((lum * 1e6 * stellarML(age, z)) / 0.4));
  const ceiling = maxPhysicalStarLum1e6LsunR(age);
  return lf.map(({ share, power }, i) => {
    const light = lum * share;
    const n =
      i === lf.length - 1
        ? remaining
        : Math.min(
            remaining - (lf.length - i - 1),
            Math.max(
              1,
              Math.ceil((light * peakWeight[i]!) / ceiling),
              Math.round(light / (bar * power || 1)),
            ),
          );
    remaining -= n;
    const tail = n % GROUP;
    const meanSquare = ((n - tail) * secondMoment[i]! + squares[i]![tail]!) / n;
    return { n, lum: light / n, relativePower: (light * meanSquare) / (n * bar) };
  });
}
