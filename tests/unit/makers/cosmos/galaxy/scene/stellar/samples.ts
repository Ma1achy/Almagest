import { gaussian } from '../../../../../../../src/core/random/scene';
import { randF32 } from '../../../../../../../src/core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../../../../../src/universe/stream/names';
import { sampleGalaxyPlace, type StellarComponentModel } from '../../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';

export function componentSamples(model: StellarComponentModel, kind: string, count: number, armModulate = false) {
  let lower = 0;
  const component = model.weights.find(entry => {
    if (entry.kind === kind) return true;
    lower += entry.weight;
    return false;
  });
  if (!component) return [];
  const point = (lower + .5 * component.weight) / model.totalWeight;
  return Array.from({ length: count }, (_, i) => {
    const u = (slot: number) => randF32(model.ctx.params.seed, STREAM_PHOTO_VARIATION, i, slot);
    let slot = 4;
    const normal = () => gaussian(() => u(slot++));
    return sampleGalaxyPlace(model, point, (i + .5) / count, u(1), u(2), u(3), normal(), normal(), normal(), i, armModulate);
  }).filter(place => place !== null);
}
