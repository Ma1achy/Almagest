import { failed, succeeded, type Result } from '../../core/result';
import type { Vector3 } from '../../core/math/vec';
import { dirAsked } from '../../core/math/geometry/direction';
import { steps, validMoment, type Moment } from '../../universe/time/clock';
import type { VerbFault } from '../plug/contract';

export interface FlightOptions {
  readonly distanceM?: number;
  readonly heightM?: number;
  readonly standKpc?: Vector3;
  readonly spot?: readonly [number, number, number];
  readonly aimDeg?: readonly [bearingDeg: number, pitchDeg: number];
  readonly lensDeg?: number;
  readonly moment?: Moment;
}

export function flightOptions(flags: Readonly<Record<string, string>>): Result<FlightOptions, VerbFault> {
  const refuse = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say } as const);
  const { distance, height, aim, lens, at, ticks } = flags;
  if (at !== undefined && ticks !== undefined) return refuse('Choose --at or --ticks');
  if (height !== undefined && distance !== undefined) return refuse('Choose --height or --distance');
  const distanceM = distance === undefined ? undefined : Number(distance);
  const heightM = height === undefined ? undefined : Number(height);
  const lensDeg = lens === undefined ? undefined : Number(lens);
  if (distanceM !== undefined && !(Number.isFinite(distanceM) && distanceM > 0)) return refuse('Give --distance above zero in metres');
  if (heightM !== undefined && !(Number.isFinite(heightM) && heightM > 0)) return refuse('Give --height above zero in metres');
  if (lensDeg !== undefined && !(lensDeg > 0 && lensDeg < 180)) return refuse('Give --lens between 0 and 180 degrees');
  const stand = flags.stand?.split(',').map(word => word.trim() ? Number(word) : NaN);
  if (stand && (stand.length !== 3 || !stand.every(Number.isFinite))) return refuse('Give --stand X,Y,Z in kiloparsecs from the centre of the galaxy');
  if (stand && distance !== undefined) return refuse('Choose --stand or --distance');
  const pair = aim?.split(',');
  const aimDeg = pair?.map(Number) as [number, number] | undefined;
  if (aimDeg && (aimDeg.length !== 2 || pair?.some(word => !word.trim()) || !Number.isFinite(aimDeg[0]) || !(Math.abs(aimDeg[1]) <= 90))) {
    return refuse('Give --aim BEARING,PITCH in degrees, with pitch between -90 and 90');
  }
  const coordinates = flags.spot?.split(',');
  if (coordinates?.some(word => !word.trim())) return refuse('Give --spot LATITUDE,LONGITUDE in degrees');
  const spot = coordinates && dirAsked(coordinates);
  if (spot && !spot.ok) return spot;
  const rawMoment = ticks ?? (at === undefined ? undefined : Number.isFinite(Number(at)) ? String(steps(Number(at))) : at);
  if (rawMoment !== undefined && !validMoment(rawMoment)) return refuse('Choose a time on the universe clock');
  return succeeded({ distanceM, heightM, standKpc: stand as Vector3 | undefined, spot: spot ? spot.value : undefined, aimDeg, lensDeg, moment: rawMoment === undefined ? undefined : BigInt(rawMoment) });
}
