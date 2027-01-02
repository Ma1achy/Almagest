import { failed, succeeded } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { WorksLight } from '../../../makers/built/space-works/light';
import { buildWorldClimate, type WorldClimate } from '../../../makers/land/climate';
import type { Answer } from '../../../universe/address/faces';
import { stars, type StarSystem } from '../../../universe/systems/record';

export function climateUnderWorks(natural: WorldClimate, groundM: (direction: Vec3) => number, system: StarSystem,
  bodyId: string, works: WorksLight): Answer<WorldClimate> {
  const suns = stars(system).filter(star => star.temperature > 0);
  const shares = suns.map(star => works.directShare(star.id, bodyId));
  if (shares.every(share => share === 1)) return succeeded(natural);
  const { record, solution } = natural;
  if (shares.length !== record.sky.suns.length || suns.some((star, index) => star.temperature !== record.sky.suns[index]!.teffK)) {
    return failed({ kind: 'part-not-in-yet', what: 'matching the seasonal climate suns to the worked stars' });
  }
  return succeeded(buildWorldClimate({
    ...record,
    sky: { ...record.sky, suns: record.sky.suns.map((sun, index) => ({ ...sun, fluxWm2: sun.fluxWm2 * shares[index]! })) },
    warmth: { greenhouse: solution.greenhouse },
  }, groundM, { n: solution.cellsAFace }));
}
