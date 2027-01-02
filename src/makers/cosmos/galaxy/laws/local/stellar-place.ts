import * as det from '../../../../../core/math/det';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { YEAR_S, seconds, type Moment } from '../../../../../universe/time/clock';
import { unevenAt } from '../../physics/gas/flow/uneven';
import { evalSpiralResponse } from '../../subsystems/disc/stellar-response';
import { evalDiscWarpZ } from '../../subsystems/disc/warp';
import { buildLocalInventory, patternAt, type GalaxyLaws } from '../face';
import type { GalaxyLawsError, Vec3Kpc } from '../types';
import { computeStarsAtPlace } from './populations';

export function stellarPlace(laws: GalaxyLaws, pointKpc: Vec3Kpc, moment: Moment): Result<ReturnType<typeof sample>, GalaxyLawsError> {
  if (pointKpc.length !== 3 || !pointKpc.every(Number.isFinite)) {
    return failed({ kind: 'bad-coordinates', where: laws.record.address, values: [...pointKpc] });
  }

  return succeeded(sample(laws, pointKpc, moment));
}

function sample(laws: GalaxyLaws, pointKpc: Vec3Kpc, moment: Moment) {
  const [xKpc, yKpc, zKpc] = pointKpc;
  const deltaSeconds = seconds(moment - laws.record.referenceMoment);
  const deltaGyr = deltaSeconds / (1e9 * YEAR_S);
  const deltaMyr = deltaGyr * 1000;

  const rKpc = det.hypot(xKpc, yKpc);
  const rawPhi = det.atan2(yKpc, xKpc);
  const kpcPerUnit = laws.structure.units.kpcPerUnit;
  const { corotationKpc, omegaPattern, turnRad } = patternAt(laws, deltaMyr);
  const patternPhi = rawPhi + turnRad;
  const patXKpc = rKpc * det.cos(patternPhi);
  const patYKpc = rKpc * det.sin(patternPhi);
  const sx = patXKpc / kpcPerUnit;
  const sy = patYKpc / kpcPerUnit;
  const sz = zKpc / kpcPerUnit;
  const sR = det.hypot(sx, sy);

  const warpZKpc = evalDiscWarpZ(laws.structure, sR, patternPhi) * kpcPerUnit;
  const heightAboveWarpKpc = zKpc - warpZKpc;

  const spiralResp = evalSpiralResponse(laws.structure, sR, patternPhi);
  const armRidge = spiralResp.ridge;
  const unevenSample = laws.structure.uneven ? unevenAt(laws.structure.uneven, sx, sy) : null;
  const chem = buildLocalInventory(laws, rKpc, heightAboveWarpKpc, armRidge, deltaGyr, patternPhi);
  const stars = computeStarsAtPlace(laws, rKpc, zKpc, heightAboveWarpKpc, armRidge, unevenSample?.stars ?? 1, chem, deltaGyr);
  return {
    rKpc, rawPhi, deltaGyr, deltaMyr, corotationKpc, omegaPattern, patternPhi, patXKpc,
    patYKpc, sx, sy, sz, sR, heightAboveWarpKpc, armRidge, unevenSample, chem, stars,
  };
}
