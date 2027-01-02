import { parsecM } from '../../../../core/physics/constants';
import { firstLightKelvin } from '../../../../core/physics/cosmology/numbers';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import type { Common } from '../../../../universe/common';
import { cosmologyIn } from '../../../../universe/cosmology';
import type { LightScene } from '../../../../engine/render/picture/contract';
import { cmbRadianceWm2Sr } from '../background/sky';
import { neutralAt } from '../deep';
import { DARK, darkLook, flight } from './flight';

export type CosmicRegime =
  | 'home'
  | 'web'
  | 'cosmic-noon'
  | 'reionisation'
  | 'first-stars'
  | 'dark-ages'
  | 'recombination';

export interface JourneyWaypoint {
  readonly index: number;
  readonly fraction: number;
  readonly distanceMpc: number;
  readonly redshift: number;
  readonly ageGyr: number;
  readonly skyTemperatureK: number;
  readonly neutralFraction: number;
  readonly regime: CosmicRegime;
  readonly label: string;
}

export interface DarkAgesRecord {
  readonly seed: number;
  readonly redshift: number;
  readonly distanceMpc: number;
  readonly frameIndex: number;
  readonly share?: number;
  readonly tanHalfFov?: number;
}

export interface DarkAgesSummary {
  readonly temperatureK: number;
  readonly redshift: number;
  readonly distanceMpc: number;
  readonly thermalRadianceWm2Sr: readonly [number, number, number];
  readonly fogWeight: number;
}

const MEGAPARSEC_M = parsecM * 1e6;

function regimeForRedshift(z: number, distanceMpc: number): CosmicRegime {
  if (distanceMpc < 1) return 'home';
  if (z < 1) return 'web';
  if (z < 5) return 'cosmic-noon';
  if (z < 15) return 'reionisation';
  if (z < 40) return 'first-stars';
  if (z < 500) return 'dark-ages';
  return 'recombination';
}

function labelForWaypoint(regime: CosmicRegime, z: number, tempK: number): string {
  switch (regime) {
    case 'home': return `Home (z = ${z.toFixed(3)})`;
    case 'web': return `Cosmic web (z = ${z.toFixed(2)})`;
    case 'cosmic-noon': return `Cosmic noon (z = ${z.toFixed(1)})`;
    case 'reionisation': return `Clearing fog (z = ${z.toFixed(1)})`;
    case 'first-stars': return `First stars (z = ${z.toFixed(0)})`;
    case 'dark-ages': return `Dark ages (z = ${z.toFixed(0)}, ${Math.round(tempK)} K)`;
    case 'recombination': return `First light (z = ${z.toFixed(0)}, ${Math.round(tempK)} K)`;
  }
}

export function waypointAtDistance(distanceMpc: number, how: Common, index = 0, fraction = 0): JourneyWaypoint {
  const law = cosmologyIn(how);
  const clampedMpc = Math.max(0, Math.min(law.comovingMpc(1150), distanceMpc));
  const redshift = clampedMpc > 0 ? law.redshiftAtComovingMpc(clampedMpc) : 0;
  const ageGyr = law.ageGyr(redshift);
  const skyTemperatureK = firstLightKelvin * (1 + redshift);
  const neutralFraction = redshift < 5 ? 0 : redshift > 15 ? 1 : neutralAt(redshift);
  const regime = regimeForRedshift(redshift, clampedMpc);
  return {
    index,
    fraction,
    distanceMpc: clampedMpc,
    redshift,
    ageGyr,
    skyTemperatureK,
    neutralFraction,
    regime,
    label: labelForWaypoint(regime, redshift, skyTemperatureK),
  };
}

export function homeToFirstLight(steps: number, how: Common): Result<readonly JourneyWaypoint[], AnswerFault> {
  if (!(steps >= 2)) {
    return failed({ kind: 'outside-law', law: 'journey', says: 'Supply at least two waypoints from home to first light.' });
  }
  const law = cosmologyIn(how);
  const path = flight(law);
  const out: JourneyWaypoint[] = [];
  for (let i = 0; i < steps; i++) {
    const fraction = i / (steps - 1);
    const distanceMpc = i === 0
      ? 0
      : path.x[Math.min(path.x.length - 1, Math.round(fraction * (path.x.length - 1)))]!;
    out.push(waypointAtDistance(distanceMpc, how, i, fraction));
  }
  return succeeded(out);
}

export function addDarkAgesToScene(scene: LightScene, record: DarkAgesRecord): Answer<DarkAgesSummary> {
  const temperatureK = firstLightKelvin * (1 + Math.max(0, record.redshift));
  const frame = Math.max(0, Math.min(DARK - 1, record.frameIndex));
  const lookNow = darkLook(frame, record.distanceMpc, record.share ?? 1);
  const thermal = cmbRadianceWm2Sr(scene.channels, temperatureK);
  const thermalPeak = Math.max(thermal[0], thermal[1], thermal[2]);
  const scaleWm2Sr = thermalPeak > 0 ? thermalPeak : 1e-6;
  const emitterId = scene.emitterId('primordial/dark-ages');

  if (thermalPeak > 0) {
    scene.add({
      kind: 'far',
      address: 'primordial/dark-ages-thermal',
      radianceWm2Sr: [thermal[0], thermal[1], thermal[2]],
    });
  }

  const fromM = Math.max(1e22, Math.max(10, record.distanceMpc) * MEGAPARSEC_M * 0.01);
  const thicknessM = Math.max(1e22, 80 * MEGAPARSEC_M);
  const invPath = 1 / thicknessM;
  const fogR = (lookNow.fog[0] + lookNow.glow[0]) * lookNow.share * scaleWm2Sr * invPath;
  const fogG = (lookNow.fog[1] + lookNow.glow[1]) * lookNow.share * scaleWm2Sr * invPath;
  const fogB = (lookNow.fog[2] + lookNow.glow[2]) * lookNow.share * scaleWm2Sr * invPath;

  if (fogR + fogG + fogB > 0) {
    scene.add({
      kind: 'volume',
      address: 'primordial/dark-ages-fog',
      emitterId,
      shape: { type: 'slab', fromM, toM: fromM + thicknessM },
      emissionWm3Sr: [fogR, fogG, fogB],
      extinctionPerM: [0.15 * invPath, 0.12 * invPath, 0.1 * invPath],
      scatteringWm3Sr: [0, 0, 0],
    });
  }

  return succeeded({
    temperatureK,
    redshift: record.redshift,
    distanceMpc: record.distanceMpc,
    thermalRadianceWm2Sr: [thermal[0], thermal[1], thermal[2]],
    fogWeight: lookNow.share,
  });
}
