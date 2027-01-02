import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { THIN_HZ_PER_THICK } from '../../catalogue/real-galaxies';
import { unevenScale } from '../../physics/gas/flow/uneven';
import type { ProceduralGalaxyParams } from '../../types';
import type { GalaxyCausesRecord, GalaxyShapeRecord } from '../types';
import { discKind, shapeFromCauses } from './shape';

export function drawnShape(causes: GalaxyCausesRecord, params: ProceduralGalaxyParams, seed: number): GalaxyShapeRecord {
  const kpcPerUnit = params.kpcPerUnit ?? (2.6 / SCENE_RD);
  const caused = shapeFromCauses(causes, seed, { unevenOverride: unevenScale(params) }), whole = caused.kind === 'merger' || caused.kind === 'ring' || caused.kind === 'elliptical';
  const arms = { armCount: params.arms, flocculence: params.flocc, barStrength: params.bar };
  return {
    ...caused,
    kind: whole ? caused.kind : discKind(caused.kind === 'lenticular', arms),
    discScaleKpc: kpcPerUnit * SCENE_RD,
    discHeightKpc: params.thick * kpcPerUnit * THIN_HZ_PER_THICK,
    bulgeRadiusKpc: params.bulgeSize * kpcPerUnit,
    bulgeAxisRatio: params.bulgeFlat,
    sersicN: params.sersicN,
    winding: (params.winding ?? 1) < 0 ? -1 : 1,
    ...arms,
    armStrength: params.armStrength,
    pitchDeg: params.pitchDeg,
    barLengthKpc: params.barLen * kpcPerUnit,
    barAngleDeg: params.barAngleDeg ?? 0,
    warpStrength: params.warpStrength ?? 0,
    warpLineOfNodesDeg: params.warpAngleDeg ?? 0,
    innerRingStrength: params.ring,
    innerRingRadiusKpc: params.ringR * kpcPerUnit,
    outerRingStrength: params.outerRing ?? 0,
    nuclearRingStrength: params.nuclearRing ?? 0,
    collisionalRingStrength: params.collisionalRing ?? 0,
    polarRingStrength: params.polarRing ?? 0,
    lopsidedM1: params.lopsidedM1 ?? 0,
  };
}
