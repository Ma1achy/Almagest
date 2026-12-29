import { unhandled, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { airGives, airTakes } from './adapters/air';
import { deadStarGives, deadStarTakes } from './adapters/sky/dead-stars';
import { dustGives, dustTakes } from './adapters/sky/dust';
import { fireGives, fireTakes } from './adapters/fires';
import { firstLightGives, firstLightTakes } from './adapters/sky/first-light';
import { gasTakes } from './adapters/sky/absorption';
import { gasGives } from './adapters/sky/gas';
import { groundGives, groundTakes } from './adapters/ground';
import { holeJetGives, holeJetTakes } from './adapters/sky/holes-jets';
import { livingBodyGives, livingBodyTakes } from './adapters/living-bodies';
import { seaGives, seaTakes } from './adapters/seas';
import { shipGives, shipTakes } from './adapters/ships';
import { starGives, starTakes } from './adapters/sky/stars';
import { swarmGives, swarmTakes } from './adapters/swarms';
import { townGives, townTakes } from './adapters/towns';
import { webGives, webTakes } from './adapters/sky/web';
import { worldGives, worldTakes } from './adapters/worlds';
import {
  FULL_SPECTRUM_BAND,
  TWELVE_BANDS,
  bandAroundUm,
  bandByName,
  bandFromEv,
  bandFromHz,
  bandFromUm,
  type BandId12,
  type SpectralBand,
} from '../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import {
  validateGivesReading,
  validateTakesReading,
  type GivesReading,
  type TakesReading,
} from './reading';
import type { LightAddress, PhysicalLightRecord } from './records';
import { resolveLightAddress, type ResolveOptions } from './resolve';

export const BAND_IDS_12: readonly BandId12[] = TWELVE_BANDS.map(b => b.id);

export {
  TWELVE_BANDS,
  FULL_SPECTRUM_BAND,
  bandAroundUm,
  bandByName,
  bandFromEv,
  bandFromHz,
  bandFromUm,
  type BandId12,
  type SpectralBand,
};

export type {
  DirectionClass,
  FamilyId,
} from './faults';
export { DIRECTION_CLASSES, FAMILY_IDS, sayLightFault } from './faults';
export type {
  DirectionAxes,
  EmissionPart,
  GivesReading,
  TakesInput,
  TakesReading,
} from './reading';
export { directionalIntensityWPerSr } from './reading';
export type {
  LightAddress,
  PhysicalLightRecord,
} from './records';
export type { ResolveOptions } from './resolve';

function checkBand(band: SpectralBand): Result<SpectralBand, LightFault> {
  return bandFromHz(band.nuLoHz, band.nuHiHz, band.id, band.label);
}

function dispatchGives(
  record: PhysicalLightRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  switch (record.kind) {
    case 'stars-and-corona':
      return starGives(record, moment, band);
    case 'dead-stars':
      return deadStarGives(record, moment, band);
    case 'holes-and-jets':
      return holeJetGives(record, moment, band);
    case 'gas-by-kind':
      return gasGives(record, moment, band);
    case 'dust':
      return dustGives(record, moment, band);
    case 'worlds-day-night':
      return worldGives(record, moment, band);
    case 'air-windows':
      return airGives(record, moment, band);
    case 'seas':
      return seaGives(record, moment, band);
    case 'ground':
      return groundGives(record, moment, band);
    case 'living-bodies':
      return livingBodyGives(record, moment, band);
    case 'towns':
      return townGives(record, moment, band);
    case 'fires':
      return fireGives(record, moment, band);
    case 'ships':
      return shipGives(record, moment, band);
    case 'swarms':
      return swarmGives(record, moment, band);
    case 'the-web':
      return webGives(record, moment, band);
    case 'first-light':
      return firstLightGives(record, moment, band);
    default:
      return unhandled(record);
  }
}

function dispatchTakes(
  record: PhysicalLightRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  switch (record.kind) {
    case 'stars-and-corona':
      return starTakes(record, band);
    case 'dead-stars':
      return deadStarTakes(record, band);
    case 'holes-and-jets':
      return holeJetTakes(record, band);
    case 'gas-by-kind':
      return gasTakes(record, band);
    case 'dust':
      return dustTakes(record, band);
    case 'worlds-day-night':
      return worldTakes(record, band);
    case 'air-windows':
      return airTakes(record, band);
    case 'seas':
      return seaTakes(record, band);
    case 'ground':
      return groundTakes(record, band);
    case 'living-bodies':
      return livingBodyTakes(record, band);
    case 'towns':
      return townTakes(record, band);
    case 'fires':
      return fireTakes(record, band);
    case 'ships':
      return shipTakes(record, band);
    case 'swarms':
      return swarmTakes(record, band);
    case 'the-web':
      return webTakes(record, band);
    case 'first-light':
      return firstLightTakes(record, band);
    default:
      return unhandled(record);
  }
}

export function gives(
  address: LightAddress,
  moment: Moment,
  band: SpectralBand,
  options: ResolveOptions = {},
): Result<GivesReading, LightFault> {
  const checkedBand = checkBand(band);
  if (!checkedBand.ok) return checkedBand;
  const resolved = resolveLightAddress(address, moment, options);
  if (!resolved.ok) return resolved;
  const reading = dispatchGives(resolved.value, moment, checkedBand.value);
  if (!reading.ok) return reading;
  return validateGivesReading(reading.value);
}

export function takes(
  address: LightAddress,
  moment: Moment,
  band: SpectralBand,
  options: ResolveOptions = {},
): Result<TakesReading, LightFault> {
  const checkedBand = checkBand(band);
  if (!checkedBand.ok) return checkedBand;
  const resolved = resolveLightAddress(address, moment, options);
  if (!resolved.ok) return resolved;
  const reading = dispatchTakes(resolved.value, checkedBand.value);
  if (!reading.ok) return reading;
  return validateTakesReading(reading.value);
}
