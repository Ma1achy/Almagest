import { newMapSample } from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import type { GalaxyScene } from '../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { mapStellarPlace, stellarComponentModel } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { componentSamples } from './stellar/samples';

export function tidalLight(scene: GalaxyScene) {
  let all = 0, tidal = 0, youngest = Infinity, releaseAgeError = 0;
  for (const { spec, map } of scene.galaxies) {
    const model = stellarComponentModel(buildGalaxyStructureContext(spec.params));
    all += model.plan.totalStellarLum1e6LsunR;
    const weight = model.weights.find(component => component.kind === 'disc')?.weight;
    if (!map || !weight) continue;
    const points = componentSamples(model, 'disc', spec.params.nStellar);
    const light = weight * spec.params.intrinsicLum1e6LsunR / points.length;
    const at = newMapSample();
    for (const point of points) {
      const { logAge } = mapStellarPlace(map, point, at);
      if (at.unbound) {
        tidal += light;
        const releasedAgeYr = 10 ** point.logAge + Math.min(1, 2 * (at.tidal ?? 1)) * map.tailAgeYr;
        releaseAgeError = Math.max(releaseAgeError, Math.abs(10 ** logAge / releasedAgeYr - 1));
        youngest = Math.min(youngest, logAge);
      }
    }
  }
  return { all, tidal, youngest, releaseAgeError };
}
