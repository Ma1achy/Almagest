import { unit } from '../../../../core/math/vec';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { VelocityMps } from '../../../../core/units';
import type { Gravity } from '../../../../makers/cosmos/galaxy/physics/gives';
import type { AnswerFault, Face, PlaceAsked, Take } from '../../../../universe/address/faces';
import type { Lens, LensRay, LensSight } from './gives';
import { toStars } from './observer/flight';
import { trace } from './path';
import { pathFromSight } from './path/sight';
import type { MicrolensTrack } from './micro/gives';
import { tracksFor } from './micro/tracks';

function ray(lens: Pick<Lens, 'masses' | 'matterAlong'>, sight: LensSight, most: number, eyeVelocityMps: VelocityMps): Result<LensRay, AnswerFault> {
  const directionSize = Math.hypot(...sight.direction);
  if (!(directionSize > 0 && Number.isFinite(directionSize) && sight.wideRad >= 0 && sight.wideRad <= Math.PI &&
    sight.farthestM > 0 && Number.isFinite(sight.farthestM) && Number.isSafeInteger(most) && most > 0)) {
    return failed({ kind: 'outside-law', law: 'lens sight', says: 'Give a finite direction, reach in metres, angle in radians and positive mass budget.' });
  }
  if (!(Math.hypot(...eyeVelocityMps) < lightSpeedMS)) {
    return failed({ kind: 'outside-law', law: 'observer velocity', says: 'Give a speed below the speed of light.' });
  }
  const observer = toStars(unit(sight.direction, directionSize), eyeVelocityMps.map(speed => speed / lightSpeedMS));
  const restSight = { ...sight, direction: observer.dir };
  const records = lens.matterAlong?.(restSight, most);
  if (records && !records.ok) return records;
  const masses = records ? pathFromSight(records.value.records, restSight) : lens.masses(restSight, most);
  if (!masses.ok) return masses;
  const path = trace([0, 0, 0], observer.dir, masses.value);
  return succeeded({
    sourceDirection: path.end === 'escaped' ? path.legs.at(-1)!.d : null,
    end: path.end,
    frequencyRatio: observer.g, properSecondsPerRestSecond: observer.properSecondsPerRestSecond,
    massCount: masses.value.length, steps: path.steps,
    ...records && { massScope: records.value.scope },
    ...records?.value.coverageErrorRad !== undefined && { coverageErrorRad: records.value.coverageErrorRad },
    segments: path.legs.map(({ x, d }) => ({ atM: x, direction: d })),
  });
}

function lensAt(gravity: Gravity): Result<Lens, AnswerFault> {
  const matterAlong = gravity.matterAlong?.bind(gravity);
  const masses = gravity.masses?.bind(gravity);
  if (!matterAlong && !masses) return failed({ kind: 'part-not-in-yet', what: 'the masses along a lens ray' });
  const source = {
    matterAlong,
    masses: matterAlong ? (sight, most) => {
      const restSight = { ...sight, direction: unit(sight.direction) };
      const found = matterAlong(restSight, most);
      return found.ok ? pathFromSight(found.value.records, restSight) : found;
    } : masses!,
  } satisfies Pick<Lens, 'masses' | 'matterAlong'>;
  const stellarPairs = gravity.stellarPairs?.bind(gravity);
  const localMicrolensTracks: Lens['localMicrolensTracks'] = stellarPairs && ((from, direction, solidAngleSr, until): Result<readonly MicrolensTrack[], AnswerFault> => {
    const sight = { from, direction, solidAngleSr, until };
    const pairs = stellarPairs(sight);
    return pairs.ok ? tracksFor(pairs.value, sight) : pairs;
  });
  return succeeded({ ...source, trace: (sight, most, velocity) => ray(source, sight, most, velocity), localMicrolensTracks });
}

export function lensFace(take: Take): Face<Lens> {
  return { async of(asked: PlaceAsked): Promise<Result<Lens, AnswerFault>> {
    const source = await take('gravity');
    if (!source.ok) return source;
    const at = await source.value.of(asked);
    return at.ok ? lensAt(at.value) : at;
  } };
}
