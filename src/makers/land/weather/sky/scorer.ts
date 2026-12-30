import { dryLapseRateKM } from '../math';
import type { WeatherWorld } from '../records';
import type { ColumnProfileInput } from './cloud-kinds';
import { readProfile } from './precip';
import { waveAir } from './stratosphere';

type Temperatures = Pick<ColumnProfileInput, 'heightsM' | 'temperatureK'>;

// source: Brunt–Väisälä frequency squared, dry parcels in hydrostatic balance.
export function stabilityN2(world: WeatherWorld, col: Temperatures, altitudeM: number, halfSpanM: number) {
  const at = (zM: number) => readProfile(col.heightsM, col.temperatureK, zM);
  const gradientKM = (at(altitudeM + halfSpanM) - at(Math.max(0, altitudeM - halfSpanM))) / Math.max(2 * halfSpanM, 10);
  return world.gravityMS2 / Math.max(at(altitudeM), 30) * (gradientKM + dryLapseRateKM(world));
}

export interface WaveStratum {
  readonly depthM: number;
  readonly eastMS: number;
  readonly northMS: number;
  readonly curvatureEastPerMS: number;
  readonly curvatureNorthPerMS: number;
  readonly stabilityPerS2: number;
}

export function wavePath(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number) {
  const path: WaveStratum[] = [];
  let bottomM = 0;
  for (const boundaryM of [...col.heightsM, altitudeM]) {
    const topM = Math.min(boundaryM, altitudeM);
    if (topM <= bottomM) continue;
    const middleM = (bottomM + topM) / 2;
    const halfM = middleM - bottomM;
    const { eastMS, northMS, temperatureK } = waveAir(world, col, middleM);
    const low = waveAir(world, col, bottomM), high = waveAir(world, col, topM);
    const below = waveAir(world, col, Math.max(0, middleM - 2 * halfM));
    const above = waveAir(world, col, middleM + 2 * halfM);
    const curvature = (key: 'eastMS' | 'northMS', value: number) =>
      (above[key] + below[key] - 2 * value) / (4 * halfM ** 2);
    const stabilityPerS2 = bottomM >= col.heightsM.at(-1)!
      ? world.gravityMS2 / temperatureK * (dryLapseRateKM(world) + (high.temperatureK - low.temperatureK) / (2 * halfM))
      : stabilityN2(world, col, middleM, halfM);
    path.push({ depthM: topM - bottomM, eastMS, northMS, stabilityPerS2,
      curvatureEastPerMS: curvature('eastMS', eastMS), curvatureNorthPerMS: curvature('northMS', northMS) });
    bottomM = topM;
    if (topM === altitudeM) break;
  }
  return path;
}

// source: Scorer (1949), stationary Taylor–Goldstein equation projected onto a horizontal Fourier mode.
// source: WKB upward radiation, evanescence above a turning level, absorption at a critical level.
export function propagation(path: readonly WaveStratum[], eastRadM: number, northRadM: number) {
  const horizontal2 = eastRadM ** 2 + northRadM ** 2;
  let phaseRad = 0, decay = 0, previousPerS = 0;
  for (const layer of path) {
    const frequencyPerS = eastRadM * layer.eastMS + northRadM * layer.northMS;
    if (!frequencyPerS || frequencyPerS * previousPerS < 0) return { phaseRad: 0, transmission: 0 };
    previousPerS = frequencyPerS;
    const curvature = eastRadM * layer.curvatureEastPerMS + northRadM * layer.curvatureNorthPerMS;
    const vertical2 = horizontal2 * (layer.stabilityPerS2 / frequencyPerS ** 2 - 1) - curvature / frequencyPerS;
    if (vertical2 < 0) decay += Math.sqrt(-vertical2) * layer.depthM;
    else phaseRad += Math.sign(frequencyPerS) * Math.sqrt(vertical2) * layer.depthM;
  }
  return { phaseRad, transmission: Math.exp(-decay) };
}
