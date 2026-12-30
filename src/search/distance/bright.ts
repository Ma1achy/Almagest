import { STELLAR_POINT_FLOATS as stride } from '../../makers/cosmos/galaxy/types';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { visitWeights } from './weights';

export function brightSummary(galaxy: number, ctx: GalaxyStructureContext, oldestGyr: number, unitPc: number, bright: Float32Array) {
  const atPc = new Float64Array(6 * bright.length / stride);
  let count = 0, lightLsunR = 0, massSun = 0, extentPc = 0;
  visitWeights(galaxy, ctx, oldestGyr, bright, star => {
    lightLsunR += star.light;
    massSun += star.massSun;
    for (let axis = 0; axis < 3; axis++) {
      const coordinatePc = star.at[axis]! * unitPc;
      atPc[count * 3 + axis] = coordinatePc;
      extentPc = Math.max(extentPc, Math.abs(coordinatePc));
    }
    count++;
  });
  return { count, lightLsunR, massSun, atPc: atPc.slice(0, 3 * count), extentPc };
}
