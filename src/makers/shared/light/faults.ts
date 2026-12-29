import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { unhandled } from '../../../core/result';

export type DirectionClass = 'isotropic' | 'dayside' | 'nightside' | 'disc' | 'beamed' | 'hemisphere';

export const DIRECTION_CLASSES: readonly DirectionClass[] = [
  'isotropic',
  'dayside',
  'nightside',
  'disc',
  'beamed',
  'hemisphere',
];

export type FamilyId =
  | 'stars-and-corona'
  | 'dead-stars'
  | 'holes-and-jets'
  | 'gas-by-kind'
  | 'dust'
  | 'worlds-day-night'
  | 'air-windows'
  | 'seas'
  | 'ground'
  | 'living-bodies'
  | 'towns'
  | 'fires'
  | 'ships'
  | 'swarms'
  | 'the-web'
  | 'first-light';

export const FAMILY_IDS: readonly FamilyId[] = [
  'stars-and-corona',
  'dead-stars',
  'holes-and-jets',
  'gas-by-kind',
  'dust',
  'worlds-day-night',
  'air-windows',
  'seas',
  'ground',
  'living-bodies',
  'towns',
  'fires',
  'ships',
  'swarms',
  'the-web',
  'first-light',
];

export function sayLightFault(fault: LightFault): string {
  switch (fault.kind) {
    case 'band-out-of-domain':
      return `Band [${fault.nuLoHz.toExponential(3)}, ${fault.nuHiHz.toExponential(3)}] Hz leaves [${fault.minHz}, ${fault.maxHz.toExponential(3)}] Hz: ${fault.why}`;
    case 'bad-band-range':
      return `Invalid ${fault.what} range [${fault.lo}, ${fault.hi}]: lower bound must be finite and not exceed upper bound`;
    case 'invalid-address':
      return `Invalid light address '${fault.address}': ${fault.why}`;
    case 'unknown-target':
      return `No ${fault.missing} found at '${fault.address}'`;
    case 'unphysical-parameter':
      return `Parameter '${fault.parameter}' = ${fault.value} is unphysical; expected ${fault.expected}`;
    case 'unattributed-power':
      return `The parts of ${fault.address} in ${fault.bandId} give ${fault.partsWatts} W of ${fault.totalWatts} W. Check each source and its direction.`;
    case 'energy-unbalanced':
      return `Energy imbalance at '${fault.address}': ${fault.wattsIn.toExponential(4)} W in vs ${fault.wattsOut.toExponential(4)} W out`;
    case 'silent-dark':
      return `Silent zero emission at '${fault.address}' in '${fault.bandId}'; give a 'Dark, because ...' reason`;
    case 'broken-partition':
      return `Takes shares at '${fault.address}' in '${fault.bandId}' sum to ${fault.sum} instead of 1`;
    default:
      return unhandled(fault);
  }
}
