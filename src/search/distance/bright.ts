import { STELLAR_POINT_FLOATS as stride } from '../../makers/cosmos/galaxy/types';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { deadBeside, held, SINGLE_STAR_LEVEL, starOf } from '../../session/galaxy/star';

export function brightSummary(galaxy: number, ctx: GalaxyStructureContext, oldestGyr: number, unitPc: number, bright: Float32Array) {
  const words = new Uint32Array(bright.buffer, bright.byteOffset, bright.length);
  const atPc = new Float64Array(6 * bright.length / stride);
  let count = 0, lightLsunR = 0, massSun = 0, extentPc = 0;
  function add(star: ReturnType<typeof starOf>) {
    lightLsunR += star.light;
    massSun += star.massSun;
    for (let axis = 0; axis < 3; axis++) {
      const coordinatePc = star.at[axis]! * unitPc;
      atPc[count * 3 + axis] = coordinatePc;
      extentPc = Math.max(extentPc, Math.abs(coordinatePc));
    }
    count++;
  }
  for (let i = 0; i < bright.length; i += stride) {
    const raw = held(bright, words, i);
    const star = starOf(galaxy, null, raw);
    if (star.light > 0) add(star);
    if (star.in[0] < SINGLE_STAR_LEVEL) continue;
    const dead = deadBeside(galaxy, starOf(galaxy, ctx, raw), oldestGyr, ctx);
    if (dead) add(dead);
  }
  return { count, lightLsunR, massSun, atPc: atPc.slice(0, 3 * count), extentPc };
}
