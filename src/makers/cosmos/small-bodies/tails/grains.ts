import { exp, log, whole } from '../../../../core/math/det';
import { radiance } from '../../../../core/physics/light/planck';
import { solarTemperatureK } from '../../../../core/physics/constants';
import { mie } from '../../../land/planet-sites/air';

type Complex = readonly [number, number];
// source: the measured tables as kept in github.com/cdominik/optool/lnk_data at these wavelengths: carbon of Preibisch 1993, olivine MgFeSiO4 and pyroxene Mg.7Fe.3SiO3 of Dorschner 1995, iron sulphide of Henning & Stognienko 1996
const WAVES_UM = [.35, .55, .7, 1, 1.5] as const, SEEN = 1;
// source: arXiv:astro-ph/0505603 table 3, share of the volume and kg a cubic metre of each in the dust of Hale-Bopp; the few per cent of silica, crystals and iron go with the silicates
const MADE_OF: readonly { readonly share: number; readonly kgM3: number; readonly index: readonly Complex[] }[] = [
  { share: .391, kgM3: 1800, index: [[1.8, .7], [2.03, .774], [2.19, .773], [2.41, .768], [2.59, .759]] },
  { share: .293, kgM3: 3710, index: [[1.774, .215], [1.758, .084], [1.737, .062], [1.726, .069], [1.773, .061]] },
  { share: .215, kgM3: 3200, index: [[1.674, .039], [1.635, .0042], [1.625, .003], [1.615, .0027], [1.602, .0017]] },
  { share: .101, kgM3: 4830, index: [[4.95, 1.139], [5.24, 1.41], [5.33, 1.69], [6.05, 2.17], [6.55, 2.62]] },
];
const SOLID_KG_M3 = MADE_OF.reduce((sum, part) => sum + part.share * part.kgM3, 0);
// source: arXiv:astro-ph/0607416 eq. 5 after Harker et al. 2002, a grain is the emptier the larger it is; the law was used from .1 to 100 um
const WHOLE_M = 1e-7, EMPTIEST_M = 1e-4;
const filled = (grainM: number, fractal: number) => grainM <= WHOLE_M ? 1 : exp((fractal - 3) * log(Math.min(grainM, EMPTIEST_M) / WHOLE_M));
export const grainKgM3 = (grainM: number, fractal: number) => SOLID_KG_M3 * filled(grainM, fractal);

const times = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const over = (a: Complex, b: Complex): Complex => { const s = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / s, (a[1] * b[0] - a[0] * b[1]) / s]; };
// source: Bruggeman 1935, all parts of a grain, the empty one too, stand alike in the mean of them all
function indexOf(full: number, wave: number): Complex {
  const parts = [...MADE_OF.map(({ share, index }) => ({ share: share * full, holds: times(index[wave]!, index[wave]!) })), { share: 1 - full, holds: [1, 0] as Complex }];
  let mean: Complex = parts.reduce<Complex>((sum, { share, holds }) => [sum[0] + share * holds[0], sum[1] + share * holds[1]], [0, 0]);
  for (let turn = 0; turn < 60; turn++) {
    let top: Complex = [0, 0], foot: Complex = [0, 0];
    for (const { share, holds } of parts) {
      const each = over([share, 0], [holds[0] + 2 * mean[0], holds[1] + 2 * mean[1]]), held = times(each, holds);
      top = [top[0] + held[0], top[1] + held[1]]; foot = [foot[0] + each[0], foot[1] + each[1]];
    }
    mean = over(top, foot);
  }
  const size = Math.sqrt(mean[0] * mean[0] + mean[1] * mean[1]), n = Math.sqrt((size + mean[0]) / 2);
  return [n, mean[1] / (2 * n)];
}

// source: Mie 1908, past this size a grain sends and takes as a large one, to some hundredths
const LARGE_M = 3e-5;
const COSINES = Float64Array.from({ length: 241 }, (_, i) => 1 - 2 * whole(i / 240, 3));

function efficiencies(grainM: number, full: number, wave: number): { readonly scatters: number; readonly pushed: number } {
  const { extinction, scatter, to } = mie(2 * Math.PI * grainM * 1e6 / WAVES_UM[wave]!, ...indexOf(full, wave), COSINES);
  let all = 0, on = 0;
  for (let i = 1; i < COSINES.length; i++) { const wide = COSINES[i - 1]! - COSINES[i]!, light = (to[i]! + to[i - 1]!) / 2; all += light * wide; on += light * wide * (COSINES[i]! + COSINES[i - 1]!) / 2; }
  return { scatters: scatter, pushed: extinction - scatter * on / all };
}

export interface Grain { readonly sends: number; readonly pushed: number }
// source: OURS, what grains send is told beside a large one of Hale-Bopp's, which comes last, when the sums run warm
export function* grainSteps(sizes: readonly number[], fractal: number): Generator<void, Grain[]> {
  const weights = WAVES_UM.map((um, i) => radiance(solarTemperatureK, um, 0) / um * log(WAVES_UM[Math.min(i + 1, WAVES_UM.length - 1)]! / WAVES_UM[Math.max(i - 1, 0)]!)), all = weights.reduce((sum, w) => sum + w, 0), out: Grain[] = [];
  for (const grainM of sizes) {
    const sizeM = Math.min(grainM, LARGE_M), full = filled(grainM, fractal);
    let pushed = 0, sends = 0;
    for (const [i, weight] of weights.entries()) { yield; const each = efficiencies(sizeM, full, i); pushed += weight / all * each.pushed; if (i === SEEN) sends = each.scatters; }
    out.push({ sends, pushed });
  }
  yield;
  large ??= efficiencies(LARGE_M, filled(LARGE_M, 2.5), SEEN).scatters;
  return out.map(({ sends, pushed }) => ({ sends: sends / large!, pushed }));
}
let large: number | undefined;
// source: arXiv:1703.00928, pieces up to 1.8 m left Hale-Bopp; ESTIMATE, a tenth of a metre for comets at large, past which light no longer moves a piece from its comet's own path
export const FINEST_M = 1e-7, COARSEST_M = .1;
export const sizesBetween = (least: number, most: number, count: number) => Array.from({ length: count }, (_, j) => least * exp((j + .5) * log(most / least) / count));
