import { STELLAR_POINT_FLOATS as stride } from '../../makers/cosmos/galaxy/types';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { StellarSum } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { BrightPositions } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/population';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { visitWeights, type Weight } from './weights';

type Bright = StellarSum & BrightPositions;
const STARS_A_STEP = 1024;

export const brightSummary = (...from: Parameters<typeof brightSteps>): Bright => atOnce(brightSteps(...from));

export function* brightSteps(galaxy: number, ctx: GalaxyStructureContext, oldestGyr: number, unitPc: number, bright: Float32Array): Generator<void, Bright> {
  const atPc = new Float64Array(6 * bright.length / stride);
  let count = 0, lightLsunR = 0, massSun = 0, extentPc = 0;
  const add = (star: Weight) => {
    lightLsunR += star.light;
    massSun += star.massSun;
    for (let axis = 0; axis < 3; axis++) {
      const coordinatePc = star.at[axis]! * unitPc;
      atPc[count * 3 + axis] = coordinatePc;
      extentPc = Math.max(extentPc, Math.abs(coordinatePc));
    }
    count++;
  };
  for (let at = 0; at < bright.length; at += STARS_A_STEP * stride) {
    visitWeights(galaxy, ctx, oldestGyr, bright.subarray(at, at + STARS_A_STEP * stride), add);
    yield;
  }
  return { count, lightLsunR, massSun, atPc: atPc.slice(0, 3 * count), extentPc };
}
