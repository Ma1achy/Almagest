import { angle, cross, len, mix, spin, unit, type Vector3 } from '../../../../core/math/vec';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { seconds, steps, type Moment } from '../../../../universe/time/clock';
import type { LiquidRecord } from '../liquids';
import type { SwellTrain } from '../light/spectrum';
import { swellExposure, swellTrain, swellsAt, type WindBelt, LEAST_OPEN, MOST_TRAIN_M } from './swell';

export interface DatedWind extends WindBelt {
  readonly moment: Moment;
}

export interface StormSwellTrack {
  readonly radiusM: number;
  readonly wind: readonly DatedWind[];
}

interface Probe {
  readonly dir: Vector3;
  readonly moment: Moment;
  readonly radiusM: number;
  readonly levelM: number;
  readonly waterShare: number;
  readonly inlandShare: number;
  readonly gravityMS2: number;
  readonly airDensityKgM3: number;
  readonly liquid: LiquidRecord;
  readonly bedHeightM: (dir: Vector3) => number;
}

interface Arrival {
  readonly when: Moment;
  readonly source: DatedWind;
}

function arrival(probe: Probe, source: DatedWind, exposure: number): Arrival {
  const { dir, radiusM, gravityMS2, airDensityKgM3, liquid } = probe;
  const train = swellTrain(dir, source, 0, exposure, gravityMS2, airDensityKgM3, liquid);
  // source: deep-water gravity wave dispersion omega = sqrt(g k), group speed d omega/d k = sqrt(g/k)/2.
  const groupMS = 0.5 * Math.sqrt(gravityMS2 * train.wavelengthM / (2 * Math.PI));
  return { when: source.moment + steps(radiusM * angle(source.from, dir) / groupMS), source };
}

function waterPath(probe: Probe, from: Vector3, turnRad: number, stormRadiusM: number): boolean {
  const { dir, radiusM, bedHeightM, levelM } = probe;
  const axis = cross(from, dir);
  const separationM = turnRad * radiusM;
  if (separationM <= stormRadiusM || len(axis) === 0 || bedHeightM(from) >= levelM) return false;
  const pole = unit(axis);
  // source: four path samples per storm radius, plus a midpoint for shorter paths.
  const segments = Math.max(2, Math.ceil(4 * separationM / stormRadiusM));
  for (let i = 1; i < segments; i++) {
    if (bedHeightM(spin(from, pole, turnRad * i / segments)) >= levelM) return false;
  }
  return true;
}

// source: OURS, a storm that runs faster than its own swell sends more than one train at a time
const ARRIVALS = 8;

export function stormSwellsAt(probe: Probe, tracks: readonly StormSwellTrack[]): SwellTrain[] {
  const { dir, moment, radiusM, gravityMS2, airDensityKgM3, liquid } = probe;
  const exposure = swellExposure(probe.waterShare, probe.inlandShare, airDensityKgM3, liquid);
  if (exposure <= LEAST_OPEN) return [];
  const swells: SwellTrain[] = [];
  for (const [track, { radiusM: stormRadiusM, wind }] of tracks.entries()) {
    let before: Arrival | undefined, arrivals = 0;
    for (const source of wind) {
      const next = arrival(probe, source, exposure);
      const crosses = before && (before.when <= moment && moment < next.when || next.when <= moment && moment < before.when);
      if (before && crosses) {
        const share = seconds(moment - before.when) / seconds(next.when - before.when);
        const from = unit(mix(before.source.from, next.source.from, share));
        const turnRad = angle(from, dir);
        if (waterPath(probe, from, turnRad, stormRadiusM)) {
          const windMS = before.source.windMS + share * (next.source.windMS - before.source.windMS);
          const train = swellTrain(dir, { from, windMS }, 0, exposure, gravityMS2, airDensityKgM3, liquid);
          // source: conservation of wave energy across a spreading great-circle ray tube, whose transverse width scales with R sin(theta).
          const spreading = Math.sqrt(Math.min(1, stormRadiusM / (radiusM * Math.sin(turnRad))));
          swells.push({ ...train, sourceId: ARRIVALS * track + arrivals++, significantHeightM: train.significantHeightM * spreading });
        }
      }
      before = next;
    }
  }
  return swells.filter(train => train.significantHeightM > 1e-3)
    .sort((a, b) => b.significantHeightM - a.significantHeightM);
}


// source: OURS, the climate sends a train from each half of the world, and the storms one from every length of their ways
export const mostSwellM = (open: number, tracks?: readonly StormSwellTrack[]): number => open > LEAST_OPEN
  ? open * MOST_TRAIN_M * Math.sqrt(tracks ? tracks.reduce((count, track) => count + Math.max(0, track.wind.length - 1), 0) : 2) : 0;

interface SwellReading {
  readonly trains: readonly SwellTrain[];
  readonly source?: 'active-storm-tracks' | 'climate';
}

export function readSwell(probe: Probe, local: boolean, belts: () => readonly WindBelt[],
  tracks?: () => Answer<readonly StormSwellTrack[]>): Answer<SwellReading> {
  if (local) return succeeded({ trains: [] });
  const { dir, waterShare, inlandShare, gravityMS2, airDensityKgM3, liquid } = probe;
  const source = tracks ? 'active-storm-tracks' : 'climate';
  if (swellExposure(waterShare, inlandShare, airDensityKgM3, liquid) <= LEAST_OPEN) return succeeded({ source, trains: [] });
  if (!tracks) return succeeded({ source, trains: swellsAt(dir, belts(), waterShare, inlandShare, gravityMS2, airDensityKgM3, liquid) });
  const history = tracks();
  return history.ok ? succeeded({ source, trains: stormSwellsAt(probe, history.value) }) : history;
}
