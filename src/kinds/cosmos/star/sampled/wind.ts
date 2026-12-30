import { failed, succeeded, type Result } from '../../../../core/result';
import { luminosityW } from '../../../../core/physics/light/stellar';
import { protonKg } from '../../../../core/physics/constants';
import type { AnswerFault } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import { fieldAtPoint } from '../../../../makers/cosmos/magnetism/sample';
import { stellarWindAt } from '../../../../makers/cosmos/magnetism/wind';
import type { StarEnvironment } from './skin';

export interface WindHere { readonly speedMS: number; readonly kgM3: number; readonly fieldT: number }

export function starWind({ inside, field, activity }: StarEnvironment, moment: Moment): (distanceM: number) => Result<WindHere, AnswerFault> {
  const radiusM = inside.shape.meanRadiusM, warmthK = activity.quietTemperatureK;
  return (distanceM): Result<WindHere, AnswerFault> => {
    if (!field.star && field.outerBoundaryKind !== 'source-surface')
      return failed({ kind: 'outside-law', law: 'stellar wind', says: 'The wind of a dead star is not in yet' });
    if (!(distanceM > radiusM) || !Number.isFinite(distanceM))
      return failed({ kind: 'outside-law', law: 'stellar wind', says: 'Ask above the surface of the star' });
    const gas = stellarWindAt({
      seed: inside.seed, luminosityW: luminosityW(radiusM, warmthK), ageGyr: inside.ageGyr, rotationPeriodS: inside.spinPeriodS,
      radiusM, flareActivity: activity.flareActivity,
    }, [distanceM, 0, 0], moment);
    const magnetic = fieldAtPoint(field, [distanceM, 0, 0]);
    if (!magnetic.ok) return failed({ kind: 'outside-law', law: 'stellar field', says: magnetic.error.kind });
    return succeeded({ speedMS: gas.speedKmS * 1e3, kgM3: gas.protonDensityCm3 * 1e6 * protonKg, fieldT: magnetic.value.magnitudeT });
  };
}
