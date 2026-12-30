import { unhandled, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { airGives, airTakes } from './adapters/air';
import { emitterGives, emitterTakes, isEmitterRecord } from './adapters/emit';
import { deadStarGives, deadStarTakes } from './adapters/sky/dead-stars';
import { dustGives, dustTakes } from './adapters/sky/dust';
import { firstLightGives, firstLightTakes } from './adapters/sky/first-light';
import { gasTakes } from './adapters/sky/absorption';
import { gasGives } from './adapters/sky/gas';
import { holeJetGives, holeJetTakes } from './adapters/sky/holes-jets';
import { starGives, starTakes } from './adapters/sky/stars';
import { webGives, webTakes } from './adapters/sky/web';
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
  if (isEmitterRecord(record)) return emitterGives(record, moment, band);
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
    case 'air-windows':
      return airGives(record, moment, band);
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
  if (isEmitterRecord(record)) return emitterTakes(record, band);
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
    case 'air-windows':
      return airTakes(record, band);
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
